import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { AmbientTask } from "@symphony/shared";
import { afterEach, describe, expect, it } from "vitest";
import { PartitionedAmbientStore } from "../partitioned-ambient-store.js";

const tempDirs: string[] = [];

function createDir() {
  const dir = mkdtempSync(join(tmpdir(), "symphony-ambient-store-"));
  tempDirs.push(dir);
  return dir;
}

function createTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-04-03T00:00:00Z",
    },
    original: { text: "Review task" },
    state: {
      kind: "enriched",
      approvalStatus: "auto",
    },
    enrichment: {
      nextActions: [],
      relatedLinks: [],
      confidence: 0.7,
    },
    evidence: [],
    memoryRefs: { shortTerm: [], longTerm: [] },
    dispatch: { preferredExecution: "none" },
    audit: {
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
    },
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("PartitionedAmbientStore", () => {
  it("stores tasks in boundary-specific backing stores", () => {
    const store = new PartitionedAmbientStore(createDir());
    store.saveTask(createTask({ id: "work-1", boundary: "work" }));
    store.saveTask(createTask({ id: "private-1", boundary: "private" }));

    expect(store.listTasks("work").map((task) => task.id)).toEqual(["work-1"]);
    expect(store.listTasks("private").map((task) => task.id)).toEqual([
      "private-1",
    ]);
  });

  it("moves a task between partitions when boundary changes", () => {
    const store = new PartitionedAmbientStore(createDir());
    store.saveTask(createTask({ id: "task-1", boundary: "ambiguous" }));
    store.saveTask(createTask({ id: "task-1", boundary: "work" }));

    expect(store.listTasks("ambiguous")).toHaveLength(0);
    expect(store.listTasks("work")[0]?.id).toBe("task-1");
  });
});
