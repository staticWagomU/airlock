import type { ProgressEvent, SshPcExecutorHostConfig } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { SqliteRunStore } from "../sqlite-run-store.js";
import type {
  SshCommandRequest,
  SshCommandResult,
} from "../ssh-command-runner.js";
import { SshPcExecutor } from "../ssh-pc-executor.js";

const host: SshPcExecutorHostConfig = {
  allowedBoundaries: ["private"],
  host: "mac-mini.local",
  id: "mac-mini",
  maxConcurrentRuns: 2,
  port: 22,
  user: "airlock",
  workspaceRoot: "/Users/airlock/workspaces",
};

const startRequest = {
  boundary: "private" as const,
  branch: "agent/issue-123",
  environment: {},
  limits: {
    maxTurns: 40,
    stallTimeoutMs: 300_000,
    timeoutMs: 3_600_000,
  },
  prompt: "Fix the failing test",
  repo: "git@github.com:staticWagomU/airlock.git",
  runId: "run_123",
  taskId: "task_123",
  workspacePolicy: "fresh" as const,
};

describe("SshPcExecutor", () => {
  it("starts a remote codex run and records run state/progress", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const commands: SshCommandRequest[] = [];
    const progress: ProgressEvent[] = [];
    const executor = new SshPcExecutor({
      commandRunner: recordingCommandRunner(commands),
      host,
      now: fixedClock(),
      progressSink: {
        async emit(event) {
          progress.push(event);
        },
      },
      runStore,
      workspaceManager: {
        async prepare(request) {
          expect(request.runId).toBe("run_123");
          return {
            workspacePath: "/Users/airlock/workspaces/runs/run_123",
          };
        },
      },
    });

    const handle = await executor.start(startRequest);

    expect(handle).toEqual({
      executorRunHandle: "ssh-pc://mac-mini/run_123",
      runId: "run_123",
    });
    expect(runStore.get("private", "run_123")).toMatchObject({
      branch: "agent/issue-123",
      executorKind: "ssh-pc",
      executorRunHandle: "ssh-pc://mac-mini/run_123",
      state: "running",
    });
    expect(commands.map((command) => command.command)).toEqual([
      "mkdir",
      "python3",
      "sh",
    ]);
    expect(commands[1].args?.[2]).toBe(
      Buffer.from(startRequest.prompt, "utf8").toString("base64"),
    );
    expect(commands[2].args?.join(" ")).toContain("codex");
    expect(progress.map((event) => event.type)).toEqual([
      "runStarted",
      "progressAppended",
    ]);
    runStore.close();
  });

  it("rejects boundary policy violations before remote commands", async () => {
    const commands: SshCommandRequest[] = [];
    const executor = new SshPcExecutor({
      commandRunner: recordingCommandRunner(commands),
      host,
      progressSink: { async emit() {} },
      runStore: new SqliteRunStore(":memory:"),
      workspaceManager: {
        async prepare() {
          throw new Error("should not prepare");
        },
      },
    });

    await expect(
      executor.start({ ...startRequest, boundary: "work" }),
    ).rejects.toThrow("not allowed");
    expect(commands).toHaveLength(0);
  });

  it("records failure reason when remote start fails", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const executor = new SshPcExecutor({
      commandRunner: recordingCommandRunner([], {
        exitCode: 1,
        stderr: "permission denied",
      }),
      host,
      progressSink: { async emit() {} },
      runStore,
      workspaceManager: {
        async prepare() {
          return { workspacePath: "/Users/airlock/workspaces/runs/run_123" };
        },
      },
    });

    await expect(executor.start(startRequest)).rejects.toThrow(
      "permission denied",
    );
    expect(runStore.get("private", "run_123")?.lastFailureReason).toContain(
      "permission denied",
    );
    runStore.close();
  });

  it("reports status and updates heartbeat for a tracked remote run", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const executor = createStartedExecutor({ runStore });

    await executor.start(startRequest);
    const status = await executor.status("run_123");

    expect(status.state).toBe("running");
    expect(status.lastHeartbeatAt).toBeDefined();
    expect(runStore.get("private", "run_123")?.lastHeartbeatAt).toBeDefined();
    runStore.close();
  });

  it("maps a missing remote process to failed status", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const executor = createStartedExecutor({
      commandRunner: failAfterSuccessfulStart("no such process"),
      runStore,
    });

    await executor.start(startRequest);
    const status = await executor.status("run_123");

    expect(status).toMatchObject({
      lastFailureReason: "no such process",
      state: "failed",
    });
    expect(runStore.get("private", "run_123")?.state).toBe("failed");
    runStore.close();
  });

  it("returns cursor-based log entries", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const executor = createStartedExecutor({
      commandRunner: recordingCommandRunner([], {
        stdout: "first\nsecond\n",
      }),
      runStore,
    });

    await executor.start(startRequest);
    const logs = await executor.logs("run_123", "0");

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
    const commands: SshCommandRequest[] = [];
    const executor = createStartedExecutor({
      commands,
      progress,
      runStore,
    });

    await executor.start(startRequest);
    await executor.resume("run_123", "continue from here");

    expect(
      commands.some((command) =>
        command.args?.includes(
          "/Users/airlock/workspaces/runs/run_123/.airlock/runs/run_123/resume-prompt.md",
        ),
      ),
    ).toBe(true);
    expect(commands.at(-1)).toMatchObject({
      args: expect.arrayContaining([
        expect.stringContaining("codex"),
        expect.stringContaining("--resume"),
      ]),
      command: "sh",
    });
    expect(progress.at(-1)).toMatchObject({
      type: "progressAppended",
    });
    runStore.close();
  });

  it("stops a tracked run and marks it cancelled", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const progress: ProgressEvent[] = [];
    const executor = createStartedExecutor({ progress, runStore });

    await executor.start(startRequest);
    await executor.stop("run_123", "user requested stop");

    expect(runStore.get("private", "run_123")?.state).toBe("cancelled");
    expect(progress.at(-1)).toMatchObject({
      finalState: "cancelled",
      reason: "user requested stop",
      type: "runFinished",
    });
    runStore.close();
  });
});

function recordingCommandRunner(
  commands: SshCommandRequest[] = [],
  resultOverrides: Partial<SshCommandResult> = {},
): {
  run(request: SshCommandRequest): Promise<SshCommandResult>;
} {
  return {
    async run(request) {
      commands.push(request);
      return {
        cancelled: false,
        exitCode: 0,
        signal: null,
        stderr: "",
        stdout: "",
        timedOut: false,
        ...resultOverrides,
      };
    },
  };
}

function fixedClock(): () => string {
  let tick = 0;
  return () => `2026-05-01T12:00:0${tick++}.000Z`;
}

function failAfterSuccessfulStart(stderr: string): {
  run(request: SshCommandRequest): Promise<SshCommandResult>;
} {
  let count = 0;
  return {
    async run() {
      count += 1;
      if (count <= 3) {
        return {
          cancelled: false,
          exitCode: 0,
          signal: null,
          stderr: "",
          stdout: "",
          timedOut: false,
        };
      }
      return {
        cancelled: false,
        exitCode: 1,
        signal: null,
        stderr,
        stdout: "",
        timedOut: false,
      };
    },
  };
}

function createStartedExecutor(options: {
  commands?: SshCommandRequest[];
  commandRunner?: {
    run(request: SshCommandRequest): Promise<SshCommandResult>;
  };
  progress?: ProgressEvent[];
  runStore: SqliteRunStore;
}): SshPcExecutor {
  const progress = options.progress ?? [];
  return new SshPcExecutor({
    commandRunner:
      options.commandRunner ?? recordingCommandRunner(options.commands ?? []),
    host,
    now: fixedClock(),
    progressSink: {
      async emit(event) {
        progress.push(event);
      },
    },
    runStore: options.runStore,
    workspaceManager: {
      async prepare() {
        return { workspacePath: "/Users/airlock/workspaces/runs/run_123" };
      },
    },
  });
}
