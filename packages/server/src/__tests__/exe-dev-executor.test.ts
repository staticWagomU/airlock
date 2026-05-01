import type { ProgressEvent } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { ExeDevExecutor, toExeDevSshHostConfig } from "../exe-dev-executor.js";
import { SqliteRunStore } from "../sqlite-run-store.js";
import type {
  SshCommandRequest,
  SshCommandResult,
} from "../ssh-command-runner.js";

const config = {
  maxConcurrentRuns: 2,
  vmName: "private-agent",
  workspaceRoot: "/home/wagomu/workspaces",
};

const startRequest = {
  boundary: "private" as const,
  branch: "agent/exe-dev",
  environment: {},
  limits: {
    maxTurns: 40,
    stallTimeoutMs: 300_000,
    timeoutMs: 3_600_000,
  },
  prompt: "Fix the failing test",
  repo: "git@github.com:staticWagomU/airlock.git",
  runId: "run_exe_123",
  taskId: "task_exe_123",
  workspacePolicy: "fresh" as const,
};

describe("ExeDevExecutor", () => {
  it("maps exe.dev config to a private-only ssh host", () => {
    expect(toExeDevSshHostConfig(config)).toMatchObject({
      allowedBoundaries: ["private"],
      host: "private-agent.exe.xyz",
      id: "private-agent",
      maxConcurrentRuns: 2,
      port: 22,
      workspaceRoot: "/home/wagomu/workspaces",
    });
  });

  it("starts a private run through the ssh process model", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const commands: SshCommandRequest[] = [];
    const progress: ProgressEvent[] = [];
    const executor = new ExeDevExecutor({
      commandRunner: recordingCommandRunner(commands),
      config,
      now: fixedClock(),
      progressSink: {
        async emit(event) {
          progress.push(event);
        },
      },
      runStore,
      workspaceManager: {
        async prepare(request) {
          expect(request.host.host).toBe("private-agent.exe.xyz");
          return {
            workspacePath: "/home/wagomu/workspaces/runs/run_exe_123",
          };
        },
      },
    });

    const handle = await executor.start(startRequest);

    expect(handle).toEqual({
      executorRunHandle: "exe-dev://private-agent/run_exe_123",
      runId: "run_exe_123",
    });
    expect(runStore.get("private", "run_exe_123")).toMatchObject({
      executorKind: "exe-dev",
      executorRunHandle: "exe-dev://private-agent/run_exe_123",
      state: "running",
    });
    expect(commands.map((command) => command.command)).toEqual([
      "mkdir",
      "python3",
      "sh",
    ]);
    expect(progress.map((event) => event.type)).toEqual([
      "runStarted",
      "progressAppended",
    ]);
    runStore.close();
  });

  it("rejects work boundary before remote commands", async () => {
    const commands: SshCommandRequest[] = [];
    const executor = new ExeDevExecutor({
      commandRunner: recordingCommandRunner(commands),
      config,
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
    ).rejects.toThrow("private-boundary only");
    expect(commands).toHaveLength(0);
  });

  it("enforces configured concurrency and exposes usage snapshot", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const executor = new ExeDevExecutor({
      commandRunner: recordingCommandRunner(),
      config: { ...config, maxConcurrentRuns: 1 },
      progressSink: { async emit() {} },
      runStore,
      workspaceManager: {
        async prepare(request) {
          return {
            workspacePath: `/home/wagomu/workspaces/runs/${request.runId}`,
          };
        },
      },
    });

    await executor.start(startRequest);
    expect(executor.getUsageSnapshot()).toMatchObject({
      activeRuns: 1,
      maxConcurrentRuns: 1,
      usageSource: "config_only",
    });
    await expect(
      executor.start({ ...startRequest, runId: "run_exe_456" }),
    ).rejects.toThrow("concurrency limit");

    await executor.stop("run_exe_123", "done");
    expect(executor.getUsageSnapshot().activeRuns).toBe(0);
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
