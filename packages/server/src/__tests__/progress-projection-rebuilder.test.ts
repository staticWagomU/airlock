import { access, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProgressEvent, Run } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { ObsidianProgressSink } from "../obsidian/obsidian-progress-sink.js";
import { rebuildActiveRunProjections } from "../progress-projection-rebuilder.js";
import { SqliteProgressEventStore } from "../sqlite-progress-event-store.js";
import { SqliteRunStore } from "../sqlite-run-store.js";

describe("rebuildActiveRunProjections", () => {
  it("rebuilds only active runs for the selected boundary", async () => {
    const runStore = new SqliteRunStore(":memory:");
    const eventStore = new SqliteProgressEventStore(":memory:");
    const vaultPath = await mkdtemp(join(tmpdir(), "airlock-rebuild-"));
    const obsidianSink = new ObsidianProgressSink({ vaultPath });

    runStore.create("work", run({ runId: "run_active" }));
    runStore.create("work", run({ runId: "run_done", state: "done" }));
    runStore.create("private", run({ runId: "run_private" }));
    eventStore.append("work", started("run_active"));
    eventStore.append("work", progress("run_active"));
    eventStore.append("work", started("run_done"));
    eventStore.append("private", started("run_private"));

    const rebuilt = await rebuildActiveRunProjections({
      boundary: "work",
      eventStore,
      obsidianSink,
      runStore,
    });

    expect(rebuilt).toBe(1);
    expect(
      await readFile(obsidianSink.notePathForRun("run_active"), "utf8"),
    ).toContain("active progress");
    await expect(
      access(obsidianSink.notePathForRun("run_done")),
    ).rejects.toThrow();

    runStore.close();
    eventStore.close();
  });
});

function run(overrides: Partial<Run> = {}): Run {
  return {
    runId: "run_active",
    taskId: "task_1",
    state: "running",
    startedAt: "2026-05-01T12:00:00.000Z",
    updatedAt: "2026-05-01T12:00:00.000Z",
    ...overrides,
  };
}

function started(runId: string): ProgressEvent {
  return {
    emittedAt: "2026-05-01T12:00:00.000Z",
    executorKind: "ssh-pc",
    runId,
    taskId: "task_1",
    type: "runStarted",
  };
}

function progress(runId: string): ProgressEvent {
  return {
    emittedAt: "2026-05-01T12:01:00.000Z",
    entry: {
      text: "active progress",
      timestamp: "2026-05-01T12:01:00.000Z",
    },
    runId,
    taskId: "task_1",
    type: "progressAppended",
  };
}
