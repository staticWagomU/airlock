import type {
  AmbientTask,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";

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

function createShortTermEntry(
  overrides: Partial<ShortTermMemoryEntry> = {},
): ShortTermMemoryEntry {
  return {
    id: "stm-1",
    boundary: "work",
    kind: "task_context",
    content: "直近の文脈",
    sourceRefs: [],
    createdAt: "2026-04-03T00:00:00Z",
    updatedAt: "2026-04-03T00:00:00Z",
    expiresAt: "2026-04-10T00:00:00Z",
    ...overrides,
  };
}

function createLongTermEntry(
  overrides: Partial<LongTermMemoryEntry> = {},
): LongTermMemoryEntry {
  return {
    id: "ltm-1",
    boundary: "private",
    kind: "project_fact",
    fact: "家計簿 repo は pnpm",
    sourceRefs: [],
    observedCount: 1,
    promotedFrom: [],
    createdAt: "2026-04-03T00:00:00Z",
    updatedAt: "2026-04-03T00:00:00Z",
    ...overrides,
  };
}

describe("InMemoryAmbientStore", () => {
  it("stores and filters ambient tasks by boundary", () => {
    const store = new InMemoryAmbientStore();
    store.saveTask(createAmbientTask({ id: "work-1", boundary: "work" }));
    store.saveTask(
      createAmbientTask({ id: "private-1", boundary: "private" }),
    );

    expect(store.listTasks()).toHaveLength(2);
    expect(store.listTasks("work")).toHaveLength(1);
    expect(store.listTasks("work")[0]?.id).toBe("work-1");
  });

  it("stores and filters short-term memory", () => {
    const store = new InMemoryAmbientStore();
    store.saveShortTermMemory(createShortTermEntry({ id: "stm-work" }));
    store.saveShortTermMemory(
      createShortTermEntry({ id: "stm-private", boundary: "private" }),
    );

    expect(store.listShortTermMemory()).toHaveLength(2);
    expect(store.listShortTermMemory("private")).toHaveLength(1);
  });

  it("drops expired short-term memory entries on read", () => {
    const store = new InMemoryAmbientStore();
    store.saveShortTermMemory(
      createShortTermEntry({
        id: "stm-expired",
        expiresAt: "2020-01-01T00:00:00Z",
      }),
    );
    store.saveShortTermMemory(createShortTermEntry({ id: "stm-active" }));

    const entries = store.listShortTermMemory();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe("stm-active");
  });

  it("stores and filters long-term memory", () => {
    const store = new InMemoryAmbientStore();
    store.saveLongTermMemory(createLongTermEntry({ id: "ltm-private" }));
    store.saveLongTermMemory(
      createLongTermEntry({
        id: "ltm-work",
        boundary: "work",
        kind: "rule_fact",
        fact: "仕事側は send 禁止",
      }),
    );

    expect(store.listLongTermMemory()).toHaveLength(2);
    expect(store.listLongTermMemory("work")).toHaveLength(1);
    expect(store.listLongTermMemory("work")[0]?.id).toBe("ltm-work");
  });
});
