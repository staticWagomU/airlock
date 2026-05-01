import { posix as path } from "node:path";
import {
  applyRunTransition,
  type Executor,
  type ExecutorLogChunk,
  type ExecutorRunHandle,
  type ExecutorRunStatus,
  type ExecutorStartRequest,
  evaluateSshPcDispatchPolicy,
  type ProgressSink,
  type Run,
  type RunStore,
  type SshPcExecutorHostConfig,
} from "@airlock/shared";
import {
  quotePosixShellArg,
  type SshCommandResult,
  type SshCommandRunner,
} from "./ssh-command-runner.js";
import type { SshRemoteWorkspaceManager } from "./ssh-remote-workspace-manager.js";

export type SshPcExecutorOptions = {
  host: SshPcExecutorHostConfig;
  runStore: RunStore;
  progressSink: ProgressSink;
  commandRunner: Pick<SshCommandRunner, "run">;
  workspaceManager: Pick<SshRemoteWorkspaceManager, "prepare">;
  codexCommand?: string;
  now?: () => string;
};

type RemoteRunFiles = {
  runDir: string;
  promptPath: string;
  logPath: string;
  pidPath: string;
};

export class SshPcExecutor implements Executor {
  readonly kind = "ssh-pc" as const;

  private readonly host: SshPcExecutorHostConfig;
  private readonly runStore: RunStore;
  private readonly progressSink: ProgressSink;
  private readonly commandRunner: Pick<SshCommandRunner, "run">;
  private readonly workspaceManager: Pick<SshRemoteWorkspaceManager, "prepare">;
  private readonly codexCommand: string;
  private readonly now: () => string;

  constructor(options: SshPcExecutorOptions) {
    this.host = options.host;
    this.runStore = options.runStore;
    this.progressSink = options.progressSink;
    this.commandRunner = options.commandRunner;
    this.workspaceManager = options.workspaceManager;
    this.codexCommand = options.codexCommand ?? "codex";
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async start(request: ExecutorStartRequest): Promise<ExecutorRunHandle> {
    const policy = evaluateSshPcDispatchPolicy(this.host, request.boundary);
    if (!policy.allowed) {
      throw new Error(policy.reason);
    }

    const preparing = await this.ensureRunState(request, "preparing");

    try {
      const workspace = await this.workspaceManager.prepare({
        branch: request.branch,
        host: this.host,
        repo: request.repo,
        runId: request.runId,
        workspacePolicy: request.workspacePolicy,
      });
      const files = remoteRunFiles(workspace.workspacePath, request.runId);

      await this.mustRun("mkdir", ["-p", files.runDir]);
      await this.writePromptFile(files.promptPath, request.prompt);
      await this.startCodexProcess(files, workspace.workspacePath);

      const handle = formatSshPcExecutorHandle(this.host.id, request.runId);
      const running = applyRunTransition(
        {
          ...preparing,
          branch: request.branch,
          executorKind: this.kind,
          executorRunHandle: handle,
        },
        "running",
        { now: this.now() },
      );
      await this.runStore.update(request.boundary, running);

      await this.progressSink.emit({
        branch: request.branch,
        emittedAt: running.updatedAt,
        executorKind: this.kind,
        runId: request.runId,
        taskId: request.taskId,
        type: "runStarted",
      });
      await this.progressSink.emit({
        emittedAt: running.updatedAt,
        entry: {
          text: `ssh-pc run started on ${this.host.id}: ${workspace.workspacePath}`,
          timestamp: running.updatedAt,
        },
        runId: request.runId,
        taskId: request.taskId,
        type: "progressAppended",
      });

      return { executorRunHandle: handle, runId: request.runId };
    } catch (error) {
      await this.runStore.updateFailureReason(
        request.boundary,
        request.runId,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  }

  async status(runId: string): Promise<ExecutorRunStatus> {
    return {
      state: "running",
      lastFailureReason: `status not implemented for ${runId}`,
    };
  }

  async logs(_runId: string, cursor = "0"): Promise<ExecutorLogChunk> {
    return { cursor, entries: [] };
  }

  async resume(_runId: string, _prompt: string): Promise<void> {
    throw new Error("ssh-pc resume is not implemented");
  }

  async stop(_runId: string, _reason: string): Promise<void> {
    throw new Error("ssh-pc stop is not implemented");
  }

  private async ensureRunState(
    request: ExecutorStartRequest,
    nextState: "preparing",
  ): Promise<Run> {
    const existing = await this.runStore.get(request.boundary, request.runId);
    const now = this.now();
    const queued =
      existing ??
      ({
        runId: request.runId,
        taskId: request.taskId,
        state: "queued",
        startedAt: now,
        updatedAt: now,
        branch: request.branch,
        executorKind: this.kind,
      } satisfies Run);

    if (!existing) {
      await this.runStore.create(request.boundary, queued);
    }

    const next = applyRunTransition(queued, nextState, { now });
    await this.runStore.update(request.boundary, next);
    return next;
  }

  private async writePromptFile(
    promptPath: string,
    prompt: string,
  ): Promise<void> {
    await this.mustRun("python3", [
      "-c",
      "import base64, pathlib, sys; pathlib.Path(sys.argv[2]).write_text(base64.b64decode(sys.argv[1]).decode(), encoding='utf-8')",
      Buffer.from(prompt, "utf8").toString("base64"),
      promptPath,
    ]);
  }

  private async startCodexProcess(
    files: RemoteRunFiles,
    workspacePath: string,
  ): Promise<void> {
    const script = [
      `cd ${quotePosixShellArg(workspacePath)}`,
      `nohup ${quotePosixShellArg(this.codexCommand)} exec --json < ${quotePosixShellArg(files.promptPath)} > ${quotePosixShellArg(files.logPath)} 2>&1 &`,
      `echo $! > ${quotePosixShellArg(files.pidPath)}`,
    ].join(" && ");
    await this.mustRun("sh", ["-lc", script]);
  }

  private async mustRun(
    command: string,
    args: string[],
  ): Promise<SshCommandResult> {
    const result = await this.commandRunner.run({
      args,
      command,
      host: this.host,
    });
    if (result.exitCode !== 0) {
      throw new Error(
        `ssh-pc remote command failed: ${command} exit=${result.exitCode ?? "signal"} ${result.stderr}`.trim(),
      );
    }
    return result;
  }
}

export function formatSshPcExecutorHandle(
  hostId: string,
  runId: string,
): string {
  return `ssh-pc://${hostId}/${runId}`;
}

function remoteRunFiles(workspacePath: string, runId: string): RemoteRunFiles {
  const runDir = path.join(workspacePath, ".airlock", "runs", runId);
  return {
    logPath: path.join(runDir, "codex.log"),
    pidPath: path.join(runDir, "codex.pid"),
    promptPath: path.join(runDir, "prompt.md"),
    runDir,
  };
}
