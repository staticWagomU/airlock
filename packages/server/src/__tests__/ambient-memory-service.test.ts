import type { AmbientTask, LongTermMemoryEntry, PromotionCandidate } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";
import {
  AUTO_PROMOTION_CONFIDENCE_THRESHOLD,
  createInitialShortTermMemoryForTask,
  findSimilarLongTermEntry,
  isNoisyContent,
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
      text: "作業メモを整理してまとめる",
    },
    state: {
      kind: "new",
      approvalStatus: "auto",
    },
    enrichment: {
      summary: "作業メモを整理してまとめる",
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

  it("auto-promotes repeated short-term memory observations (high confidence)", () => {
    const store = new InMemoryAmbientStore();
    const highConf = {
      enrichment: {
        summary: "作業メモを整理してまとめる",
        nextActions: [],
        relatedLinks: [],
        confidence: 0.9,
      },
    };
    saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-1", ...highConf }),
    );
    const result = saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-2", ...highConf }),
    );

    expect(result.longTermEntry).toBeDefined();
    expect(result.task.memoryRefs.longTerm.length).toBe(1);
    expect(store.listLongTermMemory("work")).toHaveLength(1);
  });

  describe("isNoisyContent", () => {
    it("returns true for very short content (< 10 chars)", () => {
      expect(isNoisyContent("hi")).toBe(true);
      expect(isNoisyContent("ok")).toBe(true);
      expect(isNoisyContent("a")).toBe(true);
      expect(isNoisyContent("123456789")).toBe(true);
    });

    it("returns false for content with 10 or more chars", () => {
      expect(isNoisyContent("1234567890")).toBe(false);
      expect(isNoisyContent("タスクの整理と確認を行う必要がある")).toBe(false);
    });

    it("returns true for URL-only content", () => {
      expect(isNoisyContent("https://example.com")).toBe(true);
      expect(isNoisyContent("http://example.com/path")).toBe(true);
      expect(isNoisyContent("  https://example.com/path?q=1  ")).toBe(true);
    });

    it("returns false for URL with description", () => {
      expect(isNoisyContent("参考: https://example.com")).toBe(false);
      expect(isNoisyContent("https://example.com を確認")).toBe(false);
    });

    it("returns true for timestamp-only content", () => {
      expect(isNoisyContent("2026-04-03T00:00:00Z")).toBe(true);
      expect(isNoisyContent("2026-04-03")).toBe(true);
      expect(isNoisyContent("  2026-04-03T12:30:00Z  ")).toBe(true);
    });

    it("returns false for timestamp with description", () => {
      expect(isNoisyContent("会議は 2026-04-03 に予定")).toBe(false);
    });

    it("returns true for single emoji", () => {
      expect(isNoisyContent("👍")).toBe(true);
      expect(isNoisyContent("🎉")).toBe(true);
      expect(isNoisyContent("  ✅  ")).toBe(true);
    });

    it("returns false for emoji with text (10+ chars)", () => {
      expect(isNoisyContent("👍 タスクが完了しました")).toBe(false);
    });

    it("returns true for empty or whitespace-only content", () => {
      expect(isNoisyContent("")).toBe(true);
      expect(isNoisyContent("   ")).toBe(true);
    });
  });

  it("does not auto-promote noisy content", () => {
    const store = new InMemoryAmbientStore();
    // Short noisy content -- both tasks have content "ok" which is < 10 chars
    const task1 = createAmbientTask({
      id: "ambient-noisy-1",
      original: { text: "ok" },
      enrichment: {
        summary: "ok",
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
    });
    const task2 = createAmbientTask({
      id: "ambient-noisy-2",
      original: { text: "ok" },
      enrichment: {
        summary: "ok",
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
    });

    const result1 = saveTaskWithInitialMemory(store, task1);
    const result2 = saveTaskWithInitialMemory(store, task2);

    // Even with 2 observations, noisy content should not be promoted
    expect(result1.longTermEntry).toBeUndefined();
    expect(result2.longTermEntry).toBeUndefined();
    expect(store.listLongTermMemory("work")).toHaveLength(0);
  });

  describe("findSimilarLongTermEntry (duplicate merge)", () => {
    it("returns null when no long-term entries exist", () => {
      const store = new InMemoryAmbientStore();
      const result = findSimilarLongTermEntry(store, "work", "タスク管理を改善する方法を検討する");
      expect(result).toBeNull();
    });

    it("finds entry with normalized match (case, whitespace)", () => {
      const store = new InMemoryAmbientStore();
      const existing: LongTermMemoryEntry = {
        id: "ltm-existing-1",
        boundary: "work",
        kind: "rule_fact",
        fact: "TDD approach is preferred for development",
        sourceRefs: ["task-1"],
        observedCount: 2,
        promotedFrom: ["stm-1"],
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      };
      store.saveLongTermMemory(existing);

      // Same content with different case and extra whitespace
      const result = findSimilarLongTermEntry(
        store,
        "work",
        "  TDD  Approach  Is  Preferred  for  Development  ",
      );
      expect(result).not.toBeNull();
      expect(result?.id).toBe("ltm-existing-1");
    });

    it("returns null for different content", () => {
      const store = new InMemoryAmbientStore();
      store.saveLongTermMemory({
        id: "ltm-existing-2",
        boundary: "work",
        kind: "rule_fact",
        fact: "Use vitest for testing",
        sourceRefs: ["task-1"],
        observedCount: 1,
        promotedFrom: ["stm-1"],
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      });

      const result = findSimilarLongTermEntry(store, "work", "全く異なる内容のファクト");
      expect(result).toBeNull();
    });

    it("does not match across boundaries", () => {
      const store = new InMemoryAmbientStore();
      store.saveLongTermMemory({
        id: "ltm-private-1",
        boundary: "private",
        kind: "rule_fact",
        fact: "Personal preference for morning work",
        sourceRefs: [],
        observedCount: 1,
        promotedFrom: [],
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      });

      const result = findSimilarLongTermEntry(
        store,
        "work",
        "personal preference for morning work",
      );
      expect(result).toBeNull();
    });
  });

  it("merges sourceRefs and increments observedCount on duplicate promotion", () => {
    const store = new InMemoryAmbientStore();
    const highConf = {
      enrichment: {
        summary: "作業メモを整理してまとめる",
        nextActions: [],
        relatedLinks: [],
        confidence: 0.9,
      },
    };

    // First two tasks trigger auto-promotion
    saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-dup-1", ...highConf }),
    );
    const result2 = saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-dup-2", ...highConf }),
    );
    expect(result2.longTermEntry).toBeDefined();
    const firstLtm = result2.longTermEntry!;
    const initialCount = firstLtm.observedCount;

    // Third and fourth tasks also trigger auto-promotion of same content
    saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-dup-3", ...highConf }),
    );
    saveTaskWithInitialMemory(
      store,
      createAmbientTask({ id: "ambient-dup-4", ...highConf }),
    );

    // Should still be only 1 long-term entry, not 2
    const allLtm = store.listLongTermMemory("work");
    expect(allLtm).toHaveLength(1);

    // ObservedCount should have increased
    expect(allLtm[0].observedCount).toBeGreaterThan(initialCount);
  });

  describe("confidence-based promotion", () => {
    it("auto-promotes high confidence tasks directly", () => {
      const store = new InMemoryAmbientStore();
      const highConfidenceTask = createAmbientTask({
        id: "ambient-high-conf-1",
        enrichment: {
          summary: "作業メモを整理してまとめる",
          nextActions: [],
          relatedLinks: [],
          confidence: 0.9, // > 0.8 threshold
        },
      });
      const highConfidenceTask2 = createAmbientTask({
        id: "ambient-high-conf-2",
        enrichment: {
          summary: "作業メモを整理してまとめる",
          nextActions: [],
          relatedLinks: [],
          confidence: 0.9,
        },
      });

      saveTaskWithInitialMemory(store, highConfidenceTask);
      const result = saveTaskWithInitialMemory(store, highConfidenceTask2);

      expect(result.longTermEntry).toBeDefined();
      expect(store.listLongTermMemory("work")).toHaveLength(1);
      expect(store.listPromotionCandidates("work")).toHaveLength(0);
    });

    it("queues low confidence tasks as PromotionCandidate", () => {
      const store = new InMemoryAmbientStore();
      const lowConfidenceTask = createAmbientTask({
        id: "ambient-low-conf-1",
        enrichment: {
          summary: "作業メモを整理してまとめる",
          nextActions: [],
          relatedLinks: [],
          confidence: 0.4, // < 0.8 threshold
        },
      });
      const lowConfidenceTask2 = createAmbientTask({
        id: "ambient-low-conf-2",
        enrichment: {
          summary: "作業メモを整理してまとめる",
          nextActions: [],
          relatedLinks: [],
          confidence: 0.4,
        },
      });

      saveTaskWithInitialMemory(store, lowConfidenceTask);
      const result = saveTaskWithInitialMemory(store, lowConfidenceTask2);

      // Should NOT be directly promoted
      expect(result.longTermEntry).toBeUndefined();
      expect(store.listLongTermMemory("work")).toHaveLength(0);

      // Should be queued as promotion candidate
      const candidates = store.listPromotionCandidates("work");
      expect(candidates).toHaveLength(1);
      expect(candidates[0].status).toBe("pending");
      expect(candidates[0].confidence).toBeCloseTo(0.4);
      expect(candidates[0].suggestedFact).toBe("作業メモを整理してまとめる");
    });

    it("exports AUTO_PROMOTION_CONFIDENCE_THRESHOLD constant", () => {
      expect(AUTO_PROMOTION_CONFIDENCE_THRESHOLD).toBe(0.8);
    });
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
        original: { text: "作業メモを整理してまとめる" },
        enrichment: {
          summary: "作業メモを整理してまとめる 別件",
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
