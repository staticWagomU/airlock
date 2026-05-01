import type { Boundary, Run, RunStore } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { detectAndMarkStalledRuns } from "../run-stall-detector.js";

describe("detectAndMarkStalledRuns", () => {
  it("marks running runs as stalled when all activity is stale", async () => {
    const store = new MemoryRunStore([
      run({
        lastHeartbeatAt: "2026-05-01T00:00:00.000Z",
        state: "running",
      }),
    ]);

    const result = await detectAndMarkStalledRuns({
      boundaries: ["work"],
      now: "2026-05-01T00:10:00.000Z",
      stallTimeoutMs: 60_000,
      store,
    });

    expect(result.stalledRuns).toHaveLength(1);
    expect(store.runs[0]).toMatchObject({
      lastFailureReason:
        "Run stalled: no heartbeat/log/codex/workspace activity",
      state: "stalled",
      updatedAt: "2026-05-01T00:10:00.000Z",
    });
  });

  it("keeps a run active when any activity signal is fresh", async () => {
    const store = new MemoryRunStore([
      run({
        lastHeartbeatAt: "2026-05-01T00:00:00.000Z",
        state: "running",
      }),
    ]);

    const result = await detectAndMarkStalledRuns({
      boundaries: ["work"],
      getActivity: () => ({
        codexEventAt: "2026-05-01T00:09:30.000Z",
      }),
      now: "2026-05-01T00:10:00.000Z",
      stallTimeoutMs: 60_000,
      store,
    });

    expect(result.stalledRuns).toHaveLength(0);
    expect(store.runs[0].state).toBe("running");
  });

  it("does not transition preparing or terminal runs", async () => {
    const store = new MemoryRunStore([
      run({ runId: "run-preparing", state: "preparing" }),
      run({ runId: "run-done", state: "done" }),
    ]);

    const result = await detectAndMarkStalledRuns({
      boundaries: ["work"],
      now: "2026-05-01T00:10:00.000Z",
      stallTimeoutMs: 60_000,
      store,
    });

    expect(result.stalledRuns).toHaveLength(0);
    expect(store.runs.map((entry) => entry.state)).toEqual([
      "preparing",
      "done",
    ]);
  });
});

class MemoryRunStore implements RunStore {
  constructor(readonly runs: Run[]) {}

  create(_boundary: Boundary, run: Run): void {
    this.runs.push(run);
  }

  update(_boundary: Boundary, run: Run): void {
    const index = this.runs.findIndex((entry) => entry.runId === run.runId);
    if (index < 0) throw new Error("run not found");
    this.runs[index] = run;
  }

  get(_boundary: Boundary, runId: string): Run | undefined {
    return this.runs.find((entry) => entry.runId === runId);
  }

  listByTask(_boundary: Boundary, taskId: string): Run[] {
    return this.runs.filter((entry) => entry.taskId === taskId);
  }

  listActive(_boundary: Boundary): Run[] {
    return this.runs.filter(
      (entry) => !["done", "cancelled", "blocked"].includes(entry.state),
    );
  }

  updateHeartbeat(): void {}
  updateExecutorRunHandle(): void {}
  updateFailureReason(): void {}
}

function run(overrides: Partial<Run> = {}): Run {
  return {
    runId: "run-1",
    startedAt: "2026-05-01T00:00:00.000Z",
    state: "running",
    taskId: "task-1",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}
