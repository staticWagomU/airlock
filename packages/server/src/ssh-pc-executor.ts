import { posix as path } from "node:path";
import {
  applyRunTransition,
  type Executor,
  type ExecutorKind,
  type ExecutorLogChunk,
  type ExecutorLogEntry,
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
  kind?: Extract<ExecutorKind, "ssh-pc" | "exe-dev">;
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
  resumePromptPath: string;
  stopReasonPath: string;
};

type RemoteRunRecord = {
  boundary: ExecutorStartRequest["boundary"];
  files: RemoteRunFiles;
  taskId: string;
  workspacePath: string;
};

export class SshPcExecutor implements Executor {
  readonly kind: Extract<ExecutorKind, "ssh-pc" | "exe-dev">;

  private readonly host: SshPcExecutorHostConfig;
  private readonly runStore: RunStore;
  private readonly progressSink: ProgressSink;
  private readonly commandRunner: Pick<SshCommandRunner, "run">;
  private readonly workspaceManager: Pick<SshRemoteWorkspaceManager, "prepare">;
  private readonly codexCommand: string;
  private readonly now: () => string;
  private readonly remoteRuns = new Map<string, RemoteRunRecord>();

  constructor(options: SshPcExecutorOptions) {
    this.kind = options.kind ?? "ssh-pc";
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
      this.remoteRuns.set(request.runId, {
        boundary: request.boundary,
        files,
        taskId: request.taskId,
        workspacePath: workspace.workspacePath,
      });

      await this.mustRun("mkdir", ["-p", files.runDir]);
      await this.writePromptFile(files.promptPath, request.prompt);
      await this.startCodexProcess(files, workspace.workspacePath);

      const handle = formatRemoteExecutorHandle(
        this.kind,
        this.host.id,
        request.runId,
      );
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
          text: `${this.kind} run started on ${this.host.id}: ${workspace.workspacePath}`,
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
    const record = this.requireRemoteRun(runId);
    const result = await this.commandRunner.run({
      args: [
        "-lc",
        `test -s ${quotePosixShellArg(record.files.pidPath)} && kill -0 "$(cat ${quotePosixShellArg(record.files.pidPath)})"`,
      ],
      command: "sh",
      host: this.host,
    });
    const now = this.now();
    if (result.exitCode === 0) {
      await this.runStore.updateHeartbeat(record.boundary, runId, now);
      return { lastHeartbeatAt: now, state: "running" };
    }

    const reason = result.stderr || "remote process is not running";
    await this.runStore.updateFailureReason(record.boundary, runId, reason);
    const current = await this.runStore.get(record.boundary, runId);
    if (current && current.state !== "failed") {
      await this.runStore.update(
        record.boundary,
        applyRunTransition(current, "failed", { now }),
      );
    }
    return { lastFailureReason: reason, state: "failed" };
  }

  async logs(runId: string, cursor = "0"): Promise<ExecutorLogChunk> {
    const record = this.requireRemoteRun(runId);
    const offset = parseCursor(cursor);
    const result = await this.commandRunner.run({
      args: [
        "-c",
        "import pathlib, sys; path=pathlib.Path(sys.argv[1]); offset=int(sys.argv[2]); data=path.read_text(encoding='utf-8') if path.exists() else ''; sys.stdout.write(data[offset:])",
        record.files.logPath,
        String(offset),
      ],
      command: "python3",
      host: this.host,
    });
    if (result.exitCode !== 0) {
      throw new Error(`failed to read ssh-pc log: ${result.stderr}`);
    }

    return {
      cursor: String(offset + Buffer.byteLength(result.stdout, "utf8")),
      entries: parseLogEntries(result.stdout, this.now),
    };
  }

  async resume(runId: string, prompt: string): Promise<void> {
    const record = this.requireRemoteRun(runId);
    await this.writePromptFile(record.files.resumePromptPath, prompt);
    const script = [
      `cd ${quotePosixShellArg(record.workspacePath)}`,
      `nohup ${quotePosixShellArg(this.codexCommand)} exec --resume < ${quotePosixShellArg(record.files.resumePromptPath)} >> ${quotePosixShellArg(record.files.logPath)} 2>&1 &`,
      `echo $! > ${quotePosixShellArg(record.files.pidPath)}`,
    ].join(" && ");
    await this.mustRun("sh", ["-lc", script]);
    const now = this.now();
    await this.progressSink.emit({
      emittedAt: now,
      entry: { text: "ssh-pc resume requested", timestamp: now },
      runId,
      taskId: record.taskId,
      type: "progressAppended",
    });
  }

  async stop(runId: string, reason: string): Promise<void> {
    const record = this.requireRemoteRun(runId);
    await this.writePromptFile(record.files.stopReasonPath, reason);
    await this.commandRunner.run({
      args: [
        "-lc",
        `test -s ${quotePosixShellArg(record.files.pidPath)} && kill "$(cat ${quotePosixShellArg(record.files.pidPath)})"`,
      ],
      command: "sh",
      host: this.host,
    });

    const current = await this.runStore.get(record.boundary, runId);
    if (current && current.state !== "cancelled") {
      await this.runStore.update(
        record.boundary,
        applyRunTransition(current, "cancelled", { now: this.now() }),
      );
    }
    const now = this.now();
    await this.progressSink.emit({
      emittedAt: now,
      finalState: "cancelled",
      reason,
      runId,
      taskId: record.taskId,
      type: "runFinished",
    });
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
        `${this.kind} remote command failed: ${command} exit=${result.exitCode ?? "signal"} ${result.stderr}`.trim(),
      );
    }
    return result;
  }

  private requireRemoteRun(runId: string): RemoteRunRecord {
    const record = this.remoteRuns.get(runId);
    if (!record) {
      throw new Error(
        `${this.kind} run is not tracked in this process: ${runId}`,
      );
    }
    return record;
  }
}

export function formatSshPcExecutorHandle(
  hostId: string,
  runId: string,
): string {
  return formatRemoteExecutorHandle("ssh-pc", hostId, runId);
}

export function formatRemoteExecutorHandle(
  kind: Extract<ExecutorKind, "ssh-pc" | "exe-dev">,
  hostId: string,
  runId: string,
): string {
  return `${kind}://${hostId}/${runId}`;
}

function remoteRunFiles(workspacePath: string, runId: string): RemoteRunFiles {
  const runDir = path.join(workspacePath, ".airlock", "runs", runId);
  return {
    logPath: path.join(runDir, "codex.log"),
    pidPath: path.join(runDir, "codex.pid"),
    promptPath: path.join(runDir, "prompt.md"),
    resumePromptPath: path.join(runDir, "resume-prompt.md"),
    runDir,
    stopReasonPath: path.join(runDir, "stop-reason.md"),
  };
}

function parseCursor(cursor: string): number {
  const parsed = Number.parseInt(cursor, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error("invalid ssh-pc log cursor");
  }
  return parsed;
}

function parseLogEntries(text: string, now: () => string): ExecutorLogEntry[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map((message) => ({ message, timestamp: now() }));
}
