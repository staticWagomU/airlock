import type { AmbientTask } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";
import {
  createInitialShortTermMemoryForTask,
  promoteShortTermMemory,
  saveTaskWithInitialMemory,
} from "../ambient-memory-service.js";

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-task-1",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-04-03T00:00:00Z",
    },
    original: {
      text: "整理する",
    },
    state: {
      kind: "new",
      approvalStatus: "auto",
    },
    enrichment: {
      summary: "整理する",
      nextActions: [],
      relatedLinks: [],
      confidence: 0.5,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    dispatch: {
      preferredExecution: "none",
    },
    audit: {
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
    },
    ...overrides,
  };
}

describe("ambient-memory-service", () => {
  it("creates an initial short-term memory entry for a task", () => {
    const entry = createInitialShortTermMemoryForTask(createAmbientTask());

    expect(entry.boundary).toBe("work");
    expect(entry.kind).toBe("task_context");
    expect(entry.taskId).toBe("ambient-task-1");
    expect(entry.sourceRefs).toContain("ambient-task-1");
  });

  it("saves task with initial memory ref", () => {
    const store = new InMemoryAmbientStore();
    const result = saveTaskWithInitialMemory(store, createAmbientTask());

    expect(result.task.memoryRefs.shortTerm).toEqual([result.shortTermEntry.id]);
    expect(store.listTasks("work")[0]?.memoryRefs.shortTerm).toEqual([
      result.shortTermEntry.id,
    ]);
    expect(store.listShortTermMemory("work")).toHaveLength(1);
  });

  it("auto-promotes repeated short-term memory observations", () => {
    const store = new InMemoryAmbientStore();
    saveTaskWithInitialMemory(store, createAmbientTask({ id: "ambient-1" }));
    const result = saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-2" }),
    );

    expect(result.longTermEntry).toBeDefined();
    expect(result.task.memoryRefs.longTerm.length).toBe(1);
    expect(store.listLongTermMemory("work")).toHaveLength(1);
  });

  it("promotes short-term memory entries into long-term memory", () => {
    const store = new InMemoryAmbientStore();
    const first = saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-1" }),
    ).shortTermEntry;
    const second = saveTaskWithInitialMemory(
      store,
      createAmbientTask({
        id: "ambient-2",
        original: { text: "整理する" },
        enrichment: {
          summary: "整理する 別件",
          nextActions: [],
          relatedLinks: [],
          confidence: 0.6,
        },
      }),
    ).shortTermEntry;

    const promoted = promoteShortTermMemory({
      store,
      entryIds: [first.id, second.id],
      fact: "作業メモは整理対象",
      kind: "rule_fact",
      now: "2026-04-03T01:00:00Z",
    });

    expect(promoted).not.toBeNull();
    expect(promoted?.observedCount).toBe(2);
    expect(promoted?.promotedFrom).toEqual([first.id, second.id]);
    expect(store.listLongTermMemory("work")).toHaveLength(1);
  });
});
