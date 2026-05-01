import type { ProgressEvent } from "@airlock/shared";
import { ProgressFanout } from "@airlock/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProgressEventStoreSink } from "../progress-event-store-sink.js";
import { SqliteProgressEventStore } from "../sqlite-progress-event-store.js";

describe("SqliteProgressEventStore", () => {
  let store: SqliteProgressEventStore;

  beforeEach(() => {
    store = new SqliteProgressEventStore(":memory:");
  });

  afterEach(() => {
    store.close();
  });

  it("appends and queries events by run, task, and emittedAt", () => {
    store.append(
      "work",
      started("run_1", "task_1", "2026-05-01T12:00:00.000Z"),
    );
    store.append(
      "work",
      progress("run_1", "task_1", "2026-05-01T12:01:00.000Z"),
    );
    store.append(
      "work",
      started("run_2", "task_1", "2026-05-01T12:02:00.000Z"),
    );

    expect(store.listByRun("work", "run_1").map((event) => event.type)).toEqual(
      ["runStarted", "progressAppended"],
    );
    expect(store.listByTask("work", "task_1")).toHaveLength(3);
    expect(
      store
        .listSince("work", "2026-05-01T12:01:00.000Z")
        .map((event) => event.runId),
    ).toEqual(["run_1", "run_2"]);
  });

  it("does not cross boundary namespaces", () => {
    const event = started("run_1", "task_1", "2026-05-01T12:00:00.000Z");
    store.append("work", event);
    store.append("private", event);

    expect(store.listByRun("work", "run_1")).toHaveLength(1);
    expect(store.listByRun("private", "run_1")).toHaveLength(1);
    expect(store.listByRun("ambiguous", "run_1")).toHaveLength(0);
  });

  it("can receive progress events through ProgressEventStoreSink and fanout", async () => {
    const projected: ProgressEvent[] = [];
    const fanout = new ProgressFanout([
      new ProgressEventStoreSink("work", store),
      {
        async emit(event) {
          projected.push(event);
        },
      },
    ]);

    const event = started("run_1", "task_1", "2026-05-01T12:00:00.000Z");
    await fanout.emit(event);

    expect(store.listByRun("work", "run_1")).toEqual([event]);
    expect(projected).toEqual([event]);
  });
});

function started(
  runId: string,
  taskId: string,
  emittedAt: string,
): ProgressEvent {
  return {
    emittedAt,
    executorKind: "ssh-pc",
    runId,
    taskId,
    type: "runStarted",
  };
}

function progress(
  runId: string,
  taskId: string,
  emittedAt: string,
): ProgressEvent {
  return {
    emittedAt,
    entry: {
      text: "調査中",
      timestamp: emittedAt,
    },
    runId,
    taskId,
    type: "progressAppended",
  };
}
