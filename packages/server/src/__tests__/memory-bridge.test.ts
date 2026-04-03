import type { Boundary, MemoryEntry } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";
import { syncMemoryEntryToAmbient } from "../memory-bridge.js";

function createMemoryEntry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    key: "test-key",
    value: "TDDアプローチは開発のすべてで推奨される",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe("memory-bridge", () => {
  describe("syncMemoryEntryToAmbient", () => {
    it("creates a ShortTermMemoryEntry in the ambient store", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry();
      const boundary: Boundary = "work";

      syncMemoryEntryToAmbient(entry, store, boundary);

      const stmEntries = store.listShortTermMemory("work");
      expect(stmEntries).toHaveLength(1);
      expect(stmEntries[0].content).toBe(entry.value);
      expect(stmEntries[0].boundary).toBe("work");
    });

    it("sets kind to code_context when tags contain 'code'", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry({ tags: ["code", "refactor"] });

      syncMemoryEntryToAmbient(entry, store, "work");

      const stmEntries = store.listShortTermMemory("work");
      expect(stmEntries[0].kind).toBe("code_context");
    });

    it("sets kind to communication_context when tags contain 'comm'", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry({ tags: ["comm", "slack"] });

      syncMemoryEntryToAmbient(entry, store, "work");

      const stmEntries = store.listShortTermMemory("work");
      expect(stmEntries[0].kind).toBe("communication_context");
    });

    it("sets kind to event_context when tags contain 'event' or 'meeting'", () => {
      const store = new InMemoryAmbientStore();
      const entry1 = createMemoryEntry({
        key: "event-key",
        value: "チームの週次イベントに参加する予定がある",
        tags: ["event"],
      });
      const entry2 = createMemoryEntry({
        key: "meeting-key",
        value: "月曜日の定例ミーティングで報告する",
        tags: ["meeting"],
      });

      syncMemoryEntryToAmbient(entry1, store, "work");
      syncMemoryEntryToAmbient(entry2, store, "work");

      const stmEntries = store.listShortTermMemory("work");
      expect(stmEntries.length).toBe(2);
      expect(stmEntries.every((e) => e.kind === "event_context")).toBe(true);
    });

    it("defaults to task_context when no recognized tags", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry({ tags: ["misc"] });

      syncMemoryEntryToAmbient(entry, store, "work");

      const stmEntries = store.listShortTermMemory("work");
      expect(stmEntries[0].kind).toBe("task_context");
    });

    it("defaults to task_context when no tags at all", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry({ tags: undefined });

      syncMemoryEntryToAmbient(entry, store, "private");

      const stmEntries = store.listShortTermMemory("private");
      expect(stmEntries).toHaveLength(1);
      expect(stmEntries[0].kind).toBe("task_context");
      expect(stmEntries[0].boundary).toBe("private");
    });

    it("includes the memory key as a sourceRef", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry({ key: "my-unique-key" });

      syncMemoryEntryToAmbient(entry, store, "work");

      const stmEntries = store.listShortTermMemory("work");
      expect(stmEntries[0].sourceRefs).toContain("memory:my-unique-key");
    });

    it("assigns the correct boundary", () => {
      const store = new InMemoryAmbientStore();
      const entry = createMemoryEntry();

      syncMemoryEntryToAmbient(entry, store, "private");

      const workEntries = store.listShortTermMemory("work");
      const privateEntries = store.listShortTermMemory("private");
      expect(workEntries).toHaveLength(0);
      expect(privateEntries).toHaveLength(1);
    });
  });
});
