import type {
  Executor,
  ExecutorLogChunk,
  ExecutorRunHandle,
  ExecutorRunStatus,
  ExecutorStartRequest,
  ProgressSink,
  RunStore,
  SshPcExecutorHostConfig,
} from "@airlock/shared";
import type { SshCommandRunner } from "./ssh-command-runner.js";
import { SshPcExecutor } from "./ssh-pc-executor.js";
import type { SshRemoteWorkspaceManager } from "./ssh-remote-workspace-manager.js";

export type ExeDevExecutorConfig = {
  vmName: string;
  sshHost?: string;
  user?: string;
  port?: number;
  identityFile?: string;
  workspaceRoot: string;
  maxConcurrentRuns: number;
  codexCommand?: string;
};

export type ExeDevExecutorOptions = {
  config: ExeDevExecutorConfig;
  runStore: RunStore;
  progressSink: ProgressSink;
  commandRunner: Pick<SshCommandRunner, "run">;
  workspaceManager: Pick<SshRemoteWorkspaceManager, "prepare">;
  now?: () => string;
};

export type ExeDevUsageSnapshot = {
  activeRuns: number;
  maxConcurrentRuns: number;
  billingModel: "subscription_plus_usage";
  usageSource: "config_only";
  warning: string;
};

export class ExeDevExecutor implements Executor {
  readonly kind = "exe-dev" as const;
  private readonly config: ExeDevExecutorConfig;
  private readonly delegate: SshPcExecutor;
  private readonly activeRuns = new Set<string>();

  constructor(options: ExeDevExecutorOptions) {
    this.config = options.config;
    this.delegate = new SshPcExecutor({
      codexCommand: options.config.codexCommand,
      commandRunner: options.commandRunner,
      host: toExeDevSshHostConfig(options.config),
      kind: this.kind,
      now: options.now,
      progressSink: options.progressSink,
      runStore: options.runStore,
      workspaceManager: options.workspaceManager,
    });
  }

  async start(request: ExecutorStartRequest): Promise<ExecutorRunHandle> {
    if (request.boundary !== "private") {
      throw new Error("exe-dev executor is private-boundary only");
    }
    if (this.activeRuns.size >= this.config.maxConcurrentRuns) {
      throw new Error(
        `exe-dev concurrency limit reached: ${this.activeRuns.size}/${this.config.maxConcurrentRuns}`,
      );
    }
    const handle = await this.delegate.start(request);
    this.activeRuns.add(request.runId);
    return handle;
  }

  async status(runId: string): Promise<ExecutorRunStatus> {
    const status = await this.delegate.status(runId);
    if (status.state !== "running") {
      this.activeRuns.delete(runId);
    }
    return status;
  }

  logs(runId: string, cursor?: string): Promise<ExecutorLogChunk> {
    return this.delegate.logs(runId, cursor);
  }

  resume(runId: string, prompt: string): Promise<void> {
    return this.delegate.resume(runId, prompt);
  }

  async stop(runId: string, reason: string): Promise<void> {
    try {
      await this.delegate.stop(runId, reason);
    } finally {
      this.activeRuns.delete(runId);
    }
  }

  getUsageSnapshot(): ExeDevUsageSnapshot {
    return {
      activeRuns: this.activeRuns.size,
      billingModel: "subscription_plus_usage",
      maxConcurrentRuns: this.config.maxConcurrentRuns,
      usageSource: "config_only",
      warning:
        "exe.dev has no checked machine-readable usage API; Airlock enforces configured concurrency only",
    };
  }
}

export function toExeDevSshHostConfig(
  config: ExeDevExecutorConfig,
): SshPcExecutorHostConfig {
  return {
    allowedBoundaries: ["private"],
    host: config.sshHost ?? `${config.vmName}.exe.xyz`,
    id: config.vmName,
    identityFile: config.identityFile,
    maxConcurrentRuns: config.maxConcurrentRuns,
    port: config.port ?? 22,
    user: config.user ?? process.env.USER ?? "airlock",
    workspaceRoot: config.workspaceRoot,
  };
}
