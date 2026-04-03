import type {
  AmbientTask,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteAmbientStore } from "../sqlite-ambient-store.js";

describe("SqliteAmbientStore", () => {
  let store: SqliteAmbientStore;

  beforeEach(() => {
    store = new SqliteAmbientStore(":memory:");
  });

  afterEach(() => {
    store.close();
  });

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

  function createShortTerm(
    overrides: Partial<ShortTermMemoryEntry> = {},
  ): ShortTermMemoryEntry {
    return {
      id: "stm-1",
      boundary: "work",
      kind: "task_context",
      content: "recent context",
      sourceRefs: [],
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
      expiresAt: "2099-04-03T00:00:00Z",
      ...overrides,
    };
  }

  function createLongTerm(
    overrides: Partial<LongTermMemoryEntry> = {},
  ): LongTermMemoryEntry {
    return {
      id: "ltm-1",
      boundary: "work",
      kind: "rule_fact",
      fact: "replys require review",
      sourceRefs: [],
      observedCount: 1,
      promotedFrom: [],
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
      ...overrides,
    };
  }

  it("persists and retrieves ambient tasks", () => {
    store.saveTask(createTask());
    expect(store.getTask("ambient-1")?.original.text).toBe("Review task");
    expect(store.listTasks("work")).toHaveLength(1);
  });

  it("persists memory entries and filters by boundary", () => {
    store.saveShortTermMemory(createShortTerm());
    store.saveLongTermMemory(createLongTerm());

    expect(store.listShortTermMemory("work")).toHaveLength(1);
    expect(store.listLongTermMemory("work")).toHaveLength(1);
  });

  it("removes expired short-term memory on read", () => {
    store.saveShortTermMemory(
      createShortTerm({
        id: "stm-expired",
        expiresAt: "2020-01-01T00:00:00Z",
      }),
    );

    expect(store.listShortTermMemory()).toHaveLength(0);
  });
});
