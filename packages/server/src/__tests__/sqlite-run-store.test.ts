import type { Run } from "@airlock/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteRunStore } from "../sqlite-run-store.js";

describe("SqliteRunStore", () => {
  let store: SqliteRunStore;

  beforeEach(() => {
    store = new SqliteRunStore(":memory:");
  });

  afterEach(() => {
    store.close();
  });

  it("creates, gets, and updates a run inside one boundary namespace", () => {
    store.create("work", run());

    expect(store.get("work", "run_1")?.state).toBe("queued");
    expect(store.get("private", "run_1")).toBeUndefined();

    store.update("work", run({ state: "preparing" }));
    expect(store.get("work", "run_1")?.state).toBe("preparing");
  });

  it("lists runs by task without crossing boundaries", () => {
    store.create("work", run({ runId: "run_work", taskId: "task_1" }));
    store.create("private", run({ runId: "run_private", taskId: "task_1" }));

    expect(
      store.listByTask("work", "task_1").map((entry) => entry.runId),
    ).toEqual(["run_work"]);
    expect(
      store.listByTask("private", "task_1").map((entry) => entry.runId),
    ).toEqual(["run_private"]);
  });

  it("lists only non-terminal active runs", () => {
    store.create("work", run({ runId: "run_running", state: "running" }));
    store.create("work", run({ runId: "run_done", state: "done" }));
    store.create("work", run({ runId: "run_blocked", state: "blocked" }));

    expect(store.listActive("work").map((entry) => entry.runId)).toEqual([
      "run_running",
    ]);
  });

  it("updates heartbeat, executor handle, and failure reason", () => {
    store.create("work", run());

    store.updateHeartbeat("work", "run_1", "2026-05-01T12:01:00.000Z");
    store.updateExecutorRunHandle("work", "run_1", "ssh://host/run_1");
    store.updateFailureReason("work", "run_1", "timeout");

    expect(store.get("work", "run_1")).toMatchObject({
      executorRunHandle: "ssh://host/run_1",
      lastFailureReason: "timeout",
      lastHeartbeatAt: "2026-05-01T12:01:00.000Z",
    });
  });
});

function run(overrides: Partial<Run> = {}): Run {
  return {
    runId: "run_1",
    taskId: "task_1",
    state: "queued",
    startedAt: "2026-05-01T12:00:00.000Z",
    updatedAt: "2026-05-01T12:00:00.000Z",
    ...overrides,
  };
}
