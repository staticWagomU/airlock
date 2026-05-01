import { describe, expect, it } from "vitest";
import { applyRunTransition, runSchema } from "../run.js";

const baseRun = {
  runId: "run_20260501_120000_abc",
  taskId: "task_20260501_001",
  state: "queued" as const,
  startedAt: "2026-05-01T12:00:00.000Z",
  updatedAt: "2026-05-01T12:00:00.000Z",
};

describe("Run domain model", () => {
  describe("runSchema", () => {
    it("accepts a Run with only required fields", () => {
      const result = runSchema.parse(baseRun);
      expect(result.runId).toBe(baseRun.runId);
      expect(result.taskId).toBe(baseRun.taskId);
      expect(result.state).toBe("queued");
      expect(result.startedAt).toBe(baseRun.startedAt);
      expect(result.updatedAt).toBe(baseRun.updatedAt);
    });

    it("accepts all optional fields", () => {
      const result = runSchema.parse({
        ...baseRun,
        lastHeartbeatAt: "2026-05-01T12:01:00.000Z",
        executorKind: "ssh-pc",
        executorRunHandle: "handle://run-abc",
        branch: "agent/issue-123",
        lastFailureReason: "timeout",
      });
      expect(result.lastHeartbeatAt).toBe("2026-05-01T12:01:00.000Z");
      expect(result.executorKind).toBe("ssh-pc");
      expect(result.executorRunHandle).toBe("handle://run-abc");
      expect(result.branch).toBe("agent/issue-123");
      expect(result.lastFailureReason).toBe("timeout");
    });

    it("rejects missing required runId", () => {
      const { runId: _runId, ...withoutRunId } = baseRun;
      expect(() => runSchema.parse(withoutRunId)).toThrow();
    });

    it("rejects missing required taskId", () => {
      const { taskId: _taskId, ...withoutTaskId } = baseRun;
      expect(() => runSchema.parse(withoutTaskId)).toThrow();
    });

    it("rejects unknown state", () => {
      expect(() =>
        runSchema.parse({ ...baseRun, state: "not_a_state" }),
      ).toThrow();
    });

    it("rejects non-datetime startedAt", () => {
      expect(() =>
        runSchema.parse({ ...baseRun, startedAt: "yesterday" }),
      ).toThrow();
    });

    it("rejects empty string runId", () => {
      expect(() => runSchema.parse({ ...baseRun, runId: "" })).toThrow();
    });
  });

  describe("applyRunTransition", () => {
    it("returns a new run with updated state when transition is valid", () => {
      const run = runSchema.parse(baseRun);
      const next = applyRunTransition(run, "preparing", {
        now: "2026-05-01T12:00:30.000Z",
      });

      expect(next.state).toBe("preparing");
      expect(next.runId).toBe(run.runId);
    });

    it("updates updatedAt to the provided clock value", () => {
      const run = runSchema.parse(baseRun);
      const next = applyRunTransition(run, "preparing", {
        now: "2026-05-01T12:00:30.000Z",
      });
      expect(next.updatedAt).toBe("2026-05-01T12:00:30.000Z");
    });

    it("uses Date.now() when `now` is omitted", () => {
      const run = runSchema.parse(baseRun);
      const before = Date.now();
      const next = applyRunTransition(run, "preparing");
      const after = Date.now();
      const updatedAtMs = Date.parse(next.updatedAt);
      expect(updatedAtMs).toBeGreaterThanOrEqual(before);
      expect(updatedAtMs).toBeLessThanOrEqual(after);
    });

    it("does not mutate the input run", () => {
      const run = runSchema.parse(baseRun);
      const snapshot = JSON.stringify(run);
      applyRunTransition(run, "preparing", {
        now: "2026-05-01T12:00:30.000Z",
      });
      expect(JSON.stringify(run)).toBe(snapshot);
    });

    it("throws on invalid transition (queued → running skips preparing)", () => {
      const run = runSchema.parse(baseRun);
      expect(() => applyRunTransition(run, "running")).toThrow(
        /invalid run transition/i,
      );
    });

    it("throws on transition out of terminal state (done → running)", () => {
      const run = runSchema.parse({ ...baseRun, state: "done" });
      expect(() => applyRunTransition(run, "running")).toThrow();
    });

    it("preserves optional fields across transition", () => {
      const run = runSchema.parse({
        ...baseRun,
        executorKind: "ssh-pc",
        branch: "agent/issue-9",
      });
      const next = applyRunTransition(run, "preparing", {
        now: "2026-05-01T12:00:30.000Z",
      });
      expect(next.executorKind).toBe("ssh-pc");
      expect(next.branch).toBe("agent/issue-9");
    });
  });
});
