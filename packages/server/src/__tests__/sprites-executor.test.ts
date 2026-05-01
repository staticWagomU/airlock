import type { ProgressEvent } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import {
  formatSpritesExecutorHandle,
  isMacDependentText,
  type SpritesClientPort,
  SpritesExecutor,
  type SpritesSession,
  type SpritesStartSessionRequest,
  type SpritesStreamEvent,
} from "../sprites-executor.js";
import { SqliteRunStore } from "../sqlite-run-store.js";

const config = {
  maxConcurrentRuns: 2,
  spriteName: "private-linux",
  workspaceRoot: "/home/sprite/airlock",
};

const startRequest = {
  boundary: "private" as const,
  branch: "agent/sprites",
  environment: { AIRLOCK_RUN: "1" },
  limits: {
    maxTurns: 40,
    stallTimeoutMs: 300_000,
    timeoutMs: 3_600_000,
  },
  prompt: "Run pnpm test on Linux and fix failures",
  repo: "git@github.com:staticWagomU/airlock.git",
  runId: "run_sprites_123",
  taskId: "task_sprites_123",
  workspacePolicy: "fresh" as const,
};

describe("SpritesExecutor", () => {
  it("formats stable executor handles", () => {
    expect(formatSpritesExecutorHandle("private-linux", "1847")).toBe(
      "sprites://private-linux/1847",
    );
  });

  it("detects macOS-dependent prompts", () => {
    expect(isMacDependentText("Run the iOS simulator from Xcode")).toBe(true);
    expect(isMacDependentText("Run Linux unit tests")).toBe(false);
  });

  it("starts a private Linux-complete run and records run state/progress", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const progress: ProgressEvent[] = [];
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, progress, runStore });

    const handle = await executor.start(startRequest);

    expect(handle).toEqual({
      executorRunHandle: "sprites://private-linux/session-1",
      runId: "run_sprites_123",
    });
    expect(runStore.get("private", "run_sprites_123")).toMatchObject({
      branch: "agent/sprites",
      executorKind: "sprites",
      executorRunHandle: "sprites://private-linux/session-1",
      state: "running",
    });
    expect(client.calls.map((call) => call.type)).toEqual([
      "ensureDirectory",
      "writeTextFile",
      "createCheckpoint",
      "startSession",
    ]);
    expect(client.startedSessions[0]).toMatchObject({
      command: "sh",
      cwd: "/home/sprite/airlock/runs/run_sprites_123",
      env: { AIRLOCK_RUN: "1" },
      tty: true,
    });
    expect(client.startedSessions[0]?.args.join(" ")).toContain("codex");
    expect(progress.map((event) => event.type)).toContain("runStarted");
    expect(progress.map((event) => event.type)).toContain("progressAppended");
    runStore.close();
  });

  it("rejects work boundary before client calls", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, runStore });

    await expect(
      executor.start({ ...startRequest, boundary: "work" }),
    ).rejects.toThrow("private-boundary only");
    expect(client.calls).toHaveLength(0);
    runStore.close();
  });

  it("rejects macOS-dependent prompts before client calls", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, runStore });

    await expect(
      executor.start({
        ...startRequest,
        prompt: "Open Xcode and run the iOS simulator",
      }),
    ).rejects.toThrow("Linux-complete");
    expect(client.calls).toHaveLength(0);
    runStore.close();
  });

  it("restores configured checkpoint and creates pre-run checkpoint", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient();
    const executor = createExecutor({
      client,
      configOverrides: { restoreCheckpointId: "v7" },
      runStore,
    });

    await executor.start(startRequest);

    expect(client.calls.map((call) => call.type)).toEqual([
      "restoreCheckpoint",
      "ensureDirectory",
      "writeTextFile",
      "createCheckpoint",
      "startSession",
    ]);
    expect(client.calls[0]).toMatchObject({
      checkpointId: "v7",
      type: "restoreCheckpoint",
    });
    runStore.close();
  });

  it("records failure reason when checkpoint fails", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const executor = createExecutor({
      client: fakeSpritesClient({ failCreateCheckpoint: true }),
      runStore,
    });

    await expect(executor.start(startRequest)).rejects.toThrow(
      "checkpoint failed",
    );
    expect(
      runStore.get("private", "run_sprites_123")?.lastFailureReason,
    ).toContain("checkpoint failed");
    runStore.close();
  });

  it("enforces configured concurrency and exposes usage snapshot", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient();
    const executor = createExecutor({
      client,
      configOverrides: { maxConcurrentRuns: 1 },
      runStore,
    });

    await executor.start(startRequest);
    expect(executor.getUsageSnapshot()).toMatchObject({
      activeRuns: 1,
      maxConcurrentRuns: 1,
      usageSource: "config_only",
    });
    await expect(
      executor.start({ ...startRequest, runId: "run_sprites_456" }),
    ).rejects.toThrow("concurrency limit");

    await executor.stop("run_sprites_123", "done");
    expect(executor.getUsageSnapshot().activeRuns).toBe(0);
    runStore.close();
  });

  it("reports active session status and updates heartbeat", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, runStore });

    await executor.start(startRequest);
    const status = await executor.status("run_sprites_123");

    expect(status.state).toBe("running");
    expect(status.lastHeartbeatAt).toBeDefined();
    expect(
      runStore.get("private", "run_sprites_123")?.lastHeartbeatAt,
    ).toBeDefined();
    runStore.close();
  });

  it("maps exited sessions to done or failed run state", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, runStore });

    await executor.start(startRequest);
    client.sessions = [
      { command: "sh", exitCode: 1, id: "session-1", isActive: false },
    ];

    const status = await executor.status("run_sprites_123");

    expect(status).toMatchObject({
      lastFailureReason: "sprites session exited with code 1",
      state: "failed",
    });
    expect(runStore.get("private", "run_sprites_123")?.state).toBe("failed");
    runStore.close();
  });

  it("returns cursor-based log entries", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const client = fakeSpritesClient({ logText: "first\nsecond\n" });
    const executor = createExecutor({ client, runStore });

    await executor.start(startRequest);
    const logs = await executor.logs("run_sprites_123", "0");

    expect(logs.cursor).toBe(String(Buffer.byteLength("first\nsecond\n")));
    expect(logs.entries.map((entry) => entry.message)).toEqual([
      "first",
      "second",
    ]);
    runStore.close();
  });

  it("resumes a tracked run and appends progress", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const progress: ProgressEvent[] = [];
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, progress, runStore });

    await executor.start(startRequest);
    await executor.resume("run_sprites_123", "continue from here");

    expect(client.writes.at(-1)).toMatchObject({
      content: "continue from here",
      path: expect.stringContaining("resume-prompt.md"),
    });
    expect(client.startedSessions.at(-1)?.args.join(" ")).toContain("--resume");
    expect(progress.at(-1)).toMatchObject({ type: "progressAppended" });
    runStore.close();
  });

  it("stops a tracked run and marks it cancelled", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const progress: ProgressEvent[] = [];
    const client = fakeSpritesClient();
    const executor = createExecutor({ client, progress, runStore });

    await executor.start(startRequest);
    await executor.stop("run_sprites_123", "user requested stop");

    expect(client.killedSessions).toEqual(["session-1"]);
    expect(runStore.get("private", "run_sprites_123")?.state).toBe("cancelled");
    expect(progress.at(-1)).toMatchObject({
      finalState: "cancelled",
      reason: "user requested stop",
      type: "runFinished",
    });
    runStore.close();
  });
});

function createExecutor(options: {
  client: ReturnType<typeof fakeSpritesClient>;
  configOverrides?: Partial<typeof config>;
  progress?: ProgressEvent[];
  runStore: SqliteRunStore;
}): SpritesExecutor {
  const progress = options.progress ?? [];
  return new SpritesExecutor({
    client: options.client,
    config: { ...config, ...options.configOverrides },
    now: fixedClock(),
    progressSink: {
      async emit(event) {
        progress.push(event);
      },
    },
    runStore: options.runStore,
  });
}

function fakeSpritesClient(
  options: { failCreateCheckpoint?: boolean; logText?: string } = {},
): SpritesClientPort & {
  calls: Array<Record<string, unknown>>;
  killedSessions: string[];
  sessions: SpritesSession[];
  startedSessions: SpritesStartSessionRequest[];
  writes: Array<{ path: string; content: string }>;
} {
  const client = {
    calls: [] as Array<Record<string, unknown>>,
    killedSessions: [] as string[],
    sessions: [] as SpritesSession[],
    startedSessions: [] as SpritesStartSessionRequest[],
    writes: [] as Array<{ path: string; content: string }>,
    async createCheckpoint(
      comment: string,
      onEvent: (event: SpritesStreamEvent) => Promise<void>,
    ) {
      client.calls.push({ comment, type: "createCheckpoint" });
      await onEvent({ data: "checkpointing", type: "info" });
      if (options.failCreateCheckpoint) {
        throw new Error("checkpoint failed");
      }
      return { checkpointId: "v8" };
    },
    async ensureDirectory(path: string) {
      client.calls.push({ path, type: "ensureDirectory" });
    },
    async killSession(
      sessionId: string,
      onEvent: (event: SpritesStreamEvent) => Promise<void>,
    ) {
      client.calls.push({ sessionId, type: "killSession" });
      client.killedSessions.push(sessionId);
      await onEvent({ message: "Process exited", type: "exited" });
    },
    async listSessions() {
      client.calls.push({ type: "listSessions" });
      return client.sessions;
    },
    async readTextFile(path: string, offset: number) {
      client.calls.push({ offset, path, type: "readTextFile" });
      return (options.logText ?? "").slice(offset);
    },
    async restoreCheckpoint(
      checkpointId: string,
      onEvent: (event: SpritesStreamEvent) => Promise<void>,
    ) {
      client.calls.push({ checkpointId, type: "restoreCheckpoint" });
      await onEvent({ data: "restored", type: "complete" });
    },
    async startSession(request: SpritesStartSessionRequest) {
      client.calls.push({ type: "startSession" });
      client.startedSessions.push(request);
      const sessionId = `session-${client.startedSessions.length}`;
      client.sessions = [
        { command: request.command, id: sessionId, isActive: true },
      ];
      return { sessionId };
    },
    async writeTextFile(path: string, content: string) {
      client.calls.push({ path, type: "writeTextFile" });
      client.writes.push({ content, path });
    },
  } satisfies SpritesClientPort & {
    calls: Array<Record<string, unknown>>;
    killedSessions: string[];
    sessions: SpritesSession[];
    startedSessions: SpritesStartSessionRequest[];
    writes: Array<{ path: string; content: string }>;
  };
  return client;
}

function fixedClock(): () => string {
  let tick = 0;
  return () => `2026-05-01T12:00:${String(tick++).padStart(2, "0")}.000Z`;
}
