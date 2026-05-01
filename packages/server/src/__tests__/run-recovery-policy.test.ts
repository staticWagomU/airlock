import type { Boundary, Run, RunStore } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import {
  applyThreeStrikeBlockedPolicy,
  failureSignatureForRun,
} from "../run-recovery-policy.js";

describe("failureSignatureForRun", () => {
  it("normalizes volatile numbers, hashes, and timestamps", () => {
    expect(
      failureSignatureForRun({
        lastFailureReason:
          "Exit 137 at 2026-05-01T00:00:00.000Z commit abcdef1234567890",
      }),
    ).toBe("exit <number> at <timestamp> commit <hash>");
  });
});

describe("applyThreeStrikeBlockedPolicy", () => {
  it("blocks the third failed run with the same failure signature", async () => {
    const store = new MemoryRunStore([
      run({ runId: "run-1", state: "failed", lastFailureReason: "Exit 137" }),
      run({ runId: "run-2", state: "failed", lastFailureReason: "Exit 1" }),
      run({ runId: "run-3", state: "failed", lastFailureReason: "Exit 500" }),
    ]);

    const result = await applyThreeStrikeBlockedPolicy({
      boundary: "work",
      now: "2026-05-01T00:10:00.000Z",
      runId: "run-3",
      store,
    });

    expect(result).toMatchObject({
      attemptCount: 3,
      blocked: true,
      failureSignature: "exit <number>",
    });
    expect(store.get("work", "run-3")).toMatchObject({
      lastFailureReason: "Blocked after 3 attempts: exit <number>",
      state: "blocked",
      updatedAt: "2026-05-01T00:10:00.000Z",
    });
  });

  it("does not block before the threshold", async () => {
    const store = new MemoryRunStore([
      run({ runId: "run-1", state: "failed", lastFailureReason: "timeout" }),
      run({ runId: "run-2", state: "failed", lastFailureReason: "timeout" }),
    ]);

    const result = await applyThreeStrikeBlockedPolicy({
      boundary: "work",
      runId: "run-2",
      store,
    });

    expect(result.blocked).toBe(false);
    expect(store.get("work", "run-2")?.state).toBe("failed");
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

  listActive(): Run[] {
    return [];
  }

  updateHeartbeat(): void {}
  updateExecutorRunHandle(): void {}
  updateFailureReason(): void {}
}

function run(overrides: Partial<Run> = {}): Run {
  return {
    runId: "run-1",
    startedAt: "2026-05-01T00:00:00.000Z",
    state: "failed",
    taskId: "task-1",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}
