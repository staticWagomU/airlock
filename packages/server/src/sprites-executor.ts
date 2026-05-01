import { posix as path } from "node:path";
import {
  applyRunTransition,
  type Executor,
  type ExecutorLogChunk,
  type ExecutorLogEntry,
  type ExecutorRunHandle,
  type ExecutorRunStatus,
  type ExecutorStartRequest,
  type ProgressSink,
  type Run,
  type RunStore,
} from "@airlock/shared";
import { quotePosixShellArg } from "./ssh-command-runner.js";

export type SpritesExecutorConfig = {
  spriteName: string;
  workspaceRoot: string;
  maxConcurrentRuns: number;
  codexCommand?: string;
  restoreCheckpointId?: string;
};

export type SpritesStreamEvent = {
  type: string;
  data?: string;
  message?: string;
  error?: string;
  time?: string;
  id?: string;
};

export type SpritesSession = {
  id: string;
  command: string;
  isActive: boolean;
  exitCode?: number;
};

export type SpritesStartSessionRequest = {
  command: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  tty: boolean;
};

export type SpritesClientPort = {
  ensureDirectory(path: string): Promise<void>;
  createCheckpoint(
    comment: string,
    onEvent: (event: SpritesStreamEvent) => Promise<void>,
  ): Promise<{ checkpointId?: string }>;
  restoreCheckpoint(
    checkpointId: string,
    onEvent: (event: SpritesStreamEvent) => Promise<void>,
  ): Promise<void>;
  startSession(
    request: SpritesStartSessionRequest,
  ): Promise<{ sessionId: string }>;
  listSessions(): Promise<SpritesSession[]>;
  killSession(
    sessionId: string,
    onEvent: (event: SpritesStreamEvent) => Promise<void>,
  ): Promise<void>;
  readTextFile(path: string, offset: number): Promise<string>;
  writeTextFile(path: string, content: string): Promise<void>;
};

export type SpritesExecutorOptions = {
  client: SpritesClientPort;
  config: SpritesExecutorConfig;
  runStore: RunStore;
  progressSink: ProgressSink;
  now?: () => string;
};

export type SpritesUsageSnapshot = {
  activeRuns: number;
  maxConcurrentRuns: number;
  billingModel: "usage_based";
  usageSource: "config_only";
  warning: string;
};

type SpriteRunFiles = {
  runDir: string;
  promptPath: string;
  logPath: string;
  resumePromptPath: string;
};

type SpriteRunRecord = {
  boundary: ExecutorStartRequest["boundary"];
  files: SpriteRunFiles;
  sessionId: string;
  taskId: string;
  workspacePath: string;
};

export class SpritesExecutor implements Executor {
  readonly kind = "sprites" as const;
  private readonly client: SpritesClientPort;
  private readonly config: SpritesExecutorConfig;
  private readonly runStore: RunStore;
  private readonly progressSink: ProgressSink;
  private readonly now: () => string;
  private readonly activeRuns = new Set<string>();
  private readonly spriteRuns = new Map<string, SpriteRunRecord>();

  constructor(options: SpritesExecutorOptions) {
    this.client = options.client;
    this.config = options.config;
    this.runStore = options.runStore;
    this.progressSink = options.progressSink;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async start(request: ExecutorStartRequest): Promise<ExecutorRunHandle> {
    this.assertDispatchAllowed(request);

    const preparing = await this.ensureRunState(request, "preparing");
    const workspacePath = spriteWorkspacePath(
      this.config.workspaceRoot,
      request.runId,
    );
    const files = spriteRunFiles(workspacePath, request.runId);

    try {
      if (this.config.restoreCheckpointId) {
        await this.emitProgress(
          request.runId,
          request.taskId,
          `sprites restore checkpoint requested: ${this.config.restoreCheckpointId}`,
        );
        await this.client.restoreCheckpoint(
          this.config.restoreCheckpointId,
          this.progressFromStream(request),
        );
      }

      await this.client.ensureDirectory(files.runDir);
      await this.client.writeTextFile(files.promptPath, request.prompt);
      const checkpoint = await this.client.createCheckpoint(
        `airlock before ${request.runId}`,
        this.progressFromStream(request),
      );
      if (checkpoint.checkpointId) {
        await this.emitProgress(
          request.runId,
          request.taskId,
          `sprites checkpoint created: ${checkpoint.checkpointId}`,
        );
      }

      const session = await this.client.startSession({
        args: ["-lc", startScript(this.config.codexCommand ?? "codex", files)],
        command: "sh",
        cwd: workspacePath,
        env: request.environment,
        tty: true,
      });

      const handle = formatSpritesExecutorHandle(
        this.config.spriteName,
        session.sessionId,
      );
      this.spriteRuns.set(request.runId, {
        boundary: request.boundary,
        files,
        sessionId: session.sessionId,
        taskId: request.taskId,
        workspacePath,
      });
      this.activeRuns.add(request.runId);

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
      await this.emitProgress(
        request.runId,
        request.taskId,
        `sprites run started on ${this.config.spriteName}: ${session.sessionId}`,
      );

      return { executorRunHandle: handle, runId: request.runId };
    } catch (error) {
      this.activeRuns.delete(request.runId);
      await this.runStore.updateFailureReason(
        request.boundary,
        request.runId,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  }

  async status(runId: string): Promise<ExecutorRunStatus> {
    const record = this.requireSpriteRun(runId);
    const sessions = await this.client.listSessions();
    const session = sessions.find(
      (candidate) => candidate.id === record.sessionId,
    );
    const now = this.now();

    if (session?.isActive) {
      await this.runStore.updateHeartbeat(record.boundary, runId, now);
      return { lastHeartbeatAt: now, state: "running" };
    }

    this.activeRuns.delete(runId);
    const current = await this.runStore.get(record.boundary, runId);
    if (session && session.exitCode === 0) {
      if (current?.state === "running") {
        await this.runStore.update(
          record.boundary,
          applyRunTransition(current, "done", { now }),
        );
      }
      await this.progressSink.emit({
        emittedAt: now,
        finalState: "done",
        runId,
        taskId: record.taskId,
        type: "runFinished",
      });
      return { state: "done" };
    }

    const reason = session
      ? `sprites session exited with code ${session.exitCode ?? "unknown"}`
      : "sprites session is not listed";
    await this.runStore.updateFailureReason(record.boundary, runId, reason);
    if (current?.state === "running") {
      await this.runStore.update(
        record.boundary,
        applyRunTransition(current, "failed", { now }),
      );
    }
    return { lastFailureReason: reason, state: "failed" };
  }

  async logs(runId: string, cursor = "0"): Promise<ExecutorLogChunk> {
    const record = this.requireSpriteRun(runId);
    const offset = parseCursor(cursor);
    const data = await this.client.readTextFile(record.files.logPath, offset);
    return {
      cursor: String(offset + Buffer.byteLength(data, "utf8")),
      entries: parseLogEntries(data, this.now),
    };
  }

  async resume(runId: string, prompt: string): Promise<void> {
    const record = this.requireSpriteRun(runId);
    await this.client.writeTextFile(record.files.resumePromptPath, prompt);
    const session = await this.client.startSession({
      args: [
        "-lc",
        resumeScript(this.config.codexCommand ?? "codex", record.files),
      ],
      command: "sh",
      cwd: record.workspacePath,
      env: {},
      tty: true,
    });
    this.spriteRuns.set(runId, { ...record, sessionId: session.sessionId });
    this.activeRuns.add(runId);
    await this.emitProgress(runId, record.taskId, "sprites resume requested");
  }

  async stop(runId: string, reason: string): Promise<void> {
    const record = this.requireSpriteRun(runId);
    try {
      await this.client.killSession(record.sessionId, async (event) => {
        await this.emitProgress(
          runId,
          record.taskId,
          streamEventText("sprites stop", event),
        );
      });
    } finally {
      this.activeRuns.delete(runId);
    }

    const current = await this.runStore.get(record.boundary, runId);
    if (current?.state === "running") {
      await this.runStore.update(
        record.boundary,
        applyRunTransition(current, "cancelled", { now: this.now() }),
      );
    }
    await this.progressSink.emit({
      emittedAt: this.now(),
      finalState: "cancelled",
      reason,
      runId,
      taskId: record.taskId,
      type: "runFinished",
    });
  }

  getUsageSnapshot(): SpritesUsageSnapshot {
    return {
      activeRuns: this.activeRuns.size,
      billingModel: "usage_based",
      maxConcurrentRuns: this.config.maxConcurrentRuns,
      usageSource: "config_only",
      warning:
        "Sprites has no checked machine-readable usage/concurrency endpoint; Airlock enforces configured concurrency only",
    };
  }

  private assertDispatchAllowed(request: ExecutorStartRequest): void {
    if (request.boundary !== "private") {
      throw new Error("sprites executor is private-boundary only");
    }
    if (isMacDependentText(request.prompt)) {
      throw new Error("sprites executor only accepts Linux-complete tasks");
    }
    if (this.activeRuns.size >= this.config.maxConcurrentRuns) {
      throw new Error(
        `sprites concurrency limit reached: ${this.activeRuns.size}/${this.config.maxConcurrentRuns}`,
      );
    }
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
        branch: request.branch,
        executorKind: this.kind,
        runId: request.runId,
        startedAt: now,
        state: "queued",
        taskId: request.taskId,
        updatedAt: now,
      } satisfies Run);

    if (!existing) {
      await this.runStore.create(request.boundary, queued);
    }

    const next = applyRunTransition(queued, nextState, { now });
    await this.runStore.update(request.boundary, next);
    return next;
  }

  private progressFromStream(
    request: ExecutorStartRequest,
  ): (event: SpritesStreamEvent) => Promise<void> {
    return async (event) => {
      await this.emitProgress(
        request.runId,
        request.taskId,
        streamEventText("sprites", event),
      );
    };
  }

  private async emitProgress(
    runId: string,
    taskId: string,
    text: string,
  ): Promise<void> {
    const now = this.now();
    await this.progressSink.emit({
      emittedAt: now,
      entry: { text, timestamp: now },
      runId,
      taskId,
      type: "progressAppended",
    });
  }

  private requireSpriteRun(runId: string): SpriteRunRecord {
    const record = this.spriteRuns.get(runId);
    if (!record) {
      throw new Error(`sprites run is not tracked in this process: ${runId}`);
    }
    return record;
  }
}

export function formatSpritesExecutorHandle(
  spriteName: string,
  sessionId: string,
): string {
  return `sprites://${spriteName}/${sessionId}`;
}

export function isMacDependentText(text: string): boolean {
  return /\b(macos|darwin|xcode|ios simulator|simulator\.app|applescript|osascript|keychain|launchctl|swiftui)\b/i.test(
    text,
  );
}

function spriteWorkspacePath(workspaceRoot: string, runId: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(runId)) {
    throw new Error(`invalid sprites run id: ${runId}`);
  }
  return path.join(workspaceRoot, "runs", runId);
}

function spriteRunFiles(workspacePath: string, runId: string): SpriteRunFiles {
  const runDir = path.join(workspacePath, ".airlock", "runs", runId);
  return {
    logPath: path.join(runDir, "codex.log"),
    promptPath: path.join(runDir, "prompt.md"),
    resumePromptPath: path.join(runDir, "resume-prompt.md"),
    runDir,
  };
}

function startScript(codexCommand: string, files: SpriteRunFiles): string {
  return [
    `mkdir -p ${quotePosixShellArg(files.runDir)}`,
    `${quotePosixShellArg(codexCommand)} exec --json < ${quotePosixShellArg(files.promptPath)} > ${quotePosixShellArg(files.logPath)} 2>&1`,
  ].join(" && ");
}

function resumeScript(codexCommand: string, files: SpriteRunFiles): string {
  return [
    `mkdir -p ${quotePosixShellArg(files.runDir)}`,
    `${quotePosixShellArg(codexCommand)} exec --resume < ${quotePosixShellArg(files.resumePromptPath)} >> ${quotePosixShellArg(files.logPath)} 2>&1`,
  ].join(" && ");
}

function streamEventText(prefix: string, event: SpritesStreamEvent): string {
  const message = event.error ?? event.message ?? event.data ?? event.type;
  return `${prefix} ${event.type}: ${message}`;
}

function parseCursor(cursor: string): number {
  const parsed = Number.parseInt(cursor, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error("invalid sprites log cursor");
  }
  return parsed;
}

function parseLogEntries(data: string, now: () => string): ExecutorLogEntry[] {
  return data
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map((line) => ({ message: line, timestamp: now() }));
}
