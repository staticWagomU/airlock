import type { MemoryEntry } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteMemoryStore } from "../sqlite-memory-store.js";

describe("SqliteMemoryStore", () => {
  let store: SqliteMemoryStore;

  beforeEach(() => {
    store = new SqliteMemoryStore(":memory:");
  });

  afterEach(() => {
    store.close();
  });

  // ---------------------------------------------------------------------------
  // Group 1: Basic CRUD
  // ---------------------------------------------------------------------------

  describe("Basic CRUD", () => {
    it("save() and get() should store and retrieve a memory entry", () => {
      const entry: MemoryEntry = {
        key: "test-key",
        value: "test-value",
        repo: "my-repo",
        tags: ["tag1", "tag2"],
        createdAt: 1000,
        updatedAt: 2000,
      };

      store.save(entry);
      const retrieved = store.get("test-key");

      expect(retrieved).toBeDefined();
      expect(retrieved?.key).toBe("test-key");
      expect(retrieved?.value).toBe("test-value");
      expect(retrieved?.repo).toBe("my-repo");
      expect(retrieved?.tags).toEqual(["tag1", "tag2"]);
      expect(retrieved?.createdAt).toBe(1000);
      expect(retrieved?.updatedAt).toBe(2000);
    });

    it("get() should return undefined for non-existent key", () => {
      const result = store.get("does-not-exist");

      expect(result).toBeUndefined();
    });

    it("delete() should return true when entry exists", () => {
      const entry: MemoryEntry = {
        key: "to-delete",
        value: "some value",
        createdAt: 1000,
        updatedAt: 1000,
      };

      store.save(entry);
      const result = store.delete("to-delete");

      expect(result).toBe(true);
    });

    it("delete() should return false for non-existent key", () => {
      const result = store.delete("never-saved");

      expect(result).toBe(false);
    });

    it("get() should return undefined after delete", () => {
      const entry: MemoryEntry = {
        key: "delete-then-get",
        value: "ephemeral",
        createdAt: 1000,
        updatedAt: 1000,
      };

      store.save(entry);
      store.delete("delete-then-get");
      const result = store.get("delete-then-get");

      expect(result).toBeUndefined();
    });
  });

  // ---------------------------------------------------------------------------
  // Group 2: UPSERT behavior
  // ---------------------------------------------------------------------------

  describe("UPSERT behavior", () => {
    it("save() should update existing entry when key matches", () => {
      const original: MemoryEntry = {
        key: "upsert-key",
        value: "original-value",
        createdAt: 1000,
        updatedAt: 1000,
      };

      const updated: MemoryEntry = {
        key: "upsert-key",
        value: "updated-value",
        createdAt: 1000,
        updatedAt: 2000,
      };

      store.save(original);
      store.save(updated);

      const result = store.get("upsert-key");

      expect(result).toBeDefined();
      expect(result?.value).toBe("updated-value");
      expect(result?.updatedAt).toBe(2000);
    });

    it("save() should preserve createdAt on update", () => {
      // CRITICAL TEST: INSERT OR REPLACE overwrites the entire row,
      // so if the caller passes a different createdAt, it will be overwritten.
      // The expected behavior is that createdAt should be preserved from the
      // original entry, not replaced with the new value.
      const original: MemoryEntry = {
        key: "preserve-created",
        value: "original-value",
        createdAt: 1000,
        updatedAt: 1000,
      };

      const updated: MemoryEntry = {
        key: "preserve-created",
        value: "updated-value",
        createdAt: 2000, // caller mistakenly passes a new createdAt
        updatedAt: 3000,
      };

      store.save(original);
      store.save(updated);

      const result = store.get("preserve-created");

      expect(result).toBeDefined();
      expect(result?.value).toBe("updated-value");
      expect(result?.updatedAt).toBe(3000);
      // createdAt should remain 1000 (the original creation time),
      // NOT 2000 (the value passed in the second save call)
      expect(result?.createdAt).toBe(1000);
    });
  });

  // ---------------------------------------------------------------------------
  // Group 3: Tags handling
  // ---------------------------------------------------------------------------

  describe("Tags handling", () => {
    it("save() and get() should handle tags correctly", () => {
      const entry: MemoryEntry = {
        key: "tagged-entry",
        value: "value with tags",
        tags: ["typescript", "sqlite", "test"],
        createdAt: 1000,
        updatedAt: 1000,
      };

      store.save(entry);
      const result = store.get("tagged-entry");

      expect(result).toBeDefined();
      expect(result?.tags).toEqual(["typescript", "sqlite", "test"]);
      expect(Array.isArray(result?.tags)).toBe(true);
    });

    it("save() and get() should handle entry without optional fields", () => {
      const entry: MemoryEntry = {
        key: "minimal-entry",
        value: "just key and value",
        createdAt: 1000,
        updatedAt: 1000,
      };

      store.save(entry);
      const result = store.get("minimal-entry");

      expect(result).toBeDefined();
      expect(result?.key).toBe("minimal-entry");
      expect(result?.value).toBe("just key and value");
      expect(result?.repo).toBeUndefined();
      expect(result?.tags).toBeUndefined();
      expect(result?.createdAt).toBe(1000);
      expect(result?.updatedAt).toBe(1000);
    });
  });

  // ---------------------------------------------------------------------------
  // Group 4: list() filtering
  // ---------------------------------------------------------------------------

  describe("list() filtering", () => {
    it("list() should return all entries when no filter", () => {
      store.save({ key: "a", value: "va", createdAt: 1000, updatedAt: 1000 });
      store.save({ key: "b", value: "vb", createdAt: 2000, updatedAt: 2000 });
      store.save({ key: "c", value: "vc", createdAt: 3000, updatedAt: 3000 });

      const result = store.list();

      expect(result).toHaveLength(3);
    });

    it("list() should filter by repo", () => {
      store.save({
        key: "r1",
        value: "v1",
        repo: "alpha",
        createdAt: 1000,
        updatedAt: 1000,
      });
      store.save({
        key: "r2",
        value: "v2",
        repo: "beta",
        createdAt: 2000,
        updatedAt: 2000,
      });
      store.save({
        key: "r3",
        value: "v3",
        repo: "alpha",
        createdAt: 3000,
        updatedAt: 3000,
      });

      const result = store.list({ repo: "alpha" });

      expect(result).toHaveLength(2);
      expect(result.every((e) => e.repo === "alpha")).toBe(true);
    });

    it("list() should filter by tags (all tags must match)", () => {
      store.save({
        key: "t1",
        value: "v1",
        tags: ["a", "b", "c"],
        createdAt: 1000,
        updatedAt: 1000,
      });
      store.save({
        key: "t2",
        value: "v2",
        tags: ["a"],
        createdAt: 2000,
        updatedAt: 2000,
      });
      store.save({
        key: "t3",
        value: "v3",
        tags: ["a", "b"],
        createdAt: 3000,
        updatedAt: 3000,
      });
      store.save({
        key: "t4",
        value: "v4",
        tags: ["b", "c"],
        createdAt: 4000,
        updatedAt: 4000,
      });

      const result = store.list({ tags: ["a", "b"] });

      expect(result).toHaveLength(2);
      const keys = result.map((e) => e.key);
      expect(keys).toContain("t1");
      expect(keys).toContain("t3");
    });

    it("list() should filter by repo and tags combined", () => {
      store.save({
        key: "c1",
        value: "v1",
        repo: "alpha",
        tags: ["x", "y"],
        createdAt: 1000,
        updatedAt: 1000,
      });
      store.save({
        key: "c2",
        value: "v2",
        repo: "beta",
        tags: ["x", "y"],
        createdAt: 2000,
        updatedAt: 2000,
      });
      store.save({
        key: "c3",
        value: "v3",
        repo: "alpha",
        tags: ["x"],
        createdAt: 3000,
        updatedAt: 3000,
      });
      store.save({
        key: "c4",
        value: "v4",
        repo: "alpha",
        tags: ["x", "y", "z"],
        createdAt: 4000,
        updatedAt: 4000,
      });

      const result = store.list({ repo: "alpha", tags: ["x", "y"] });

      expect(result).toHaveLength(2);
      const keys = result.map((e) => e.key);
      expect(keys).toContain("c1");
      expect(keys).toContain("c4");
    });

    it("list() should return empty array when no entries match filter", () => {
      store.save({
        key: "n1",
        value: "v1",
        repo: "alpha",
        createdAt: 1000,
        updatedAt: 1000,
      });
      store.save({
        key: "n2",
        value: "v2",
        repo: "beta",
        createdAt: 2000,
        updatedAt: 2000,
      });

      const result = store.list({ repo: "gamma" });

      expect(result).toEqual([]);
    });

    it("list() should return entries ordered by updatedAt descending", () => {
      store.save({ key: "o1", value: "v1", createdAt: 1000, updatedAt: 1000 });
      store.save({ key: "o2", value: "v2", createdAt: 2000, updatedAt: 3000 });
      store.save({ key: "o3", value: "v3", createdAt: 3000, updatedAt: 2000 });

      const result = store.list();

      expect(result).toHaveLength(3);
      expect(result[0].key).toBe("o2"); // updatedAt: 3000
      expect(result[1].key).toBe("o3"); // updatedAt: 2000
      expect(result[2].key).toBe("o1"); // updatedAt: 1000
    });
  });

  // ---------------------------------------------------------------------------
  // Group 5: toMarkdown()
  // ---------------------------------------------------------------------------

  describe("toMarkdown()", () => {
    it("toMarkdown() should return empty string when no entries", () => {
      const result = store.toMarkdown();

      expect(result).toBe("");
    });

    it("toMarkdown() should format entries as markdown", () => {
      store.save({
        key: "my-key",
        value: "Some important note",
        repo: "my-repo",
        tags: ["tag1", "tag2"],
        createdAt: 1000,
        updatedAt: 1700000000000,
      });

      const result = store.toMarkdown();

      expect(result).toContain("## my-key");
      expect(result).toContain("Some important note");
      expect(result).toContain("- repo: my-repo");
      expect(result).toContain("- tags: tag1, tag2");
      expect(result).toContain(
        `- updated: ${new Date(1700000000000).toISOString()}`,
      );
      expect(result).toContain("---");
    });

    it("toMarkdown() should respect filter", () => {
      store.save({
        key: "md1",
        value: "val1",
        repo: "alpha",
        createdAt: 1000,
        updatedAt: 1000,
      });
      store.save({
        key: "md2",
        value: "val2",
        repo: "beta",
        createdAt: 2000,
        updatedAt: 2000,
      });
      store.save({
        key: "md3",
        value: "val3",
        repo: "alpha",
        createdAt: 3000,
        updatedAt: 3000,
      });

      const result = store.toMarkdown({ repo: "alpha" });

      expect(result).toContain("## md1");
      expect(result).toContain("## md3");
      expect(result).not.toContain("## md2");
    });
  });

  // ---------------------------------------------------------------------------
  // Group 6: saveSession()
  // ---------------------------------------------------------------------------

  describe("saveSession()", () => {
    it("should not throw when saving a session", () => {
      expect(() =>
        store.saveSession({
          id: "session-1",
          taskId: "task-1",
          agentType: "claude-code",
          status: "running",
          startedAt: Date.now(),
        }),
      ).not.toThrow();
    });

    it("should be idempotent (INSERT OR REPLACE)", () => {
      const session = {
        id: "session-dup",
        taskId: "task-1",
        agentType: "claude-code",
        status: "running",
        startedAt: Date.now(),
      };

      store.saveSession(session);

      expect(() =>
        store.saveSession({
          ...session,
          status: "completed",
          tokenInput: 100,
          tokenOutput: 200,
        }),
      ).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // Group 7: updateSession()
  // ---------------------------------------------------------------------------

  describe("updateSession()", () => {
    it("should update session status without error", () => {
      store.saveSession({
        id: "session-upd",
        taskId: "task-2",
        agentType: "codex",
        status: "running",
        startedAt: Date.now(),
      });

      expect(() =>
        store.updateSession("session-upd", { status: "completed" }),
      ).not.toThrow();
    });

    it("should handle partial updates (status only, no endedAt or tokens)", () => {
      store.saveSession({
        id: "session-partial",
        taskId: "task-3",
        agentType: "claude-code",
        status: "running",
        startedAt: Date.now(),
      });

      expect(() =>
        store.updateSession("session-partial", { status: "failed" }),
      ).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // Group 8: recordMetric()
  // ---------------------------------------------------------------------------

  describe("recordMetric()", () => {
    it("should record a metric without error", () => {
      expect(() =>
        store.recordMetric("task_completed", {
          taskId: "task-1",
          duration: 5000,
        }),
      ).not.toThrow();
    });

    it("should use current timestamp when not provided", () => {
      expect(() =>
        store.recordMetric("session_started", { sessionId: "s-1" }),
      ).not.toThrow();
    });

    it("should accept complex payload objects", () => {
      const complexPayload = {
        taskId: "task-42",
        metrics: {
          tokenInput: 1500,
          tokenOutput: 3200,
          duration: 12000,
        },
        tags: ["experiment", "batch-run"],
        nested: {
          deeply: {
            value: true,
          },
        },
      };

      expect(() =>
        store.recordMetric("batch_complete", complexPayload, 1700000000000),
      ).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // Group 9: close()
  // ---------------------------------------------------------------------------

  describe("close()", () => {
    it("should close the database and cause subsequent operations to throw", () => {
      // Create a separate store instance so we don't break the shared one
      const tempStore = new SqliteMemoryStore(":memory:");

      tempStore.close();

      expect(() =>
        tempStore.save({
          key: "after-close",
          value: "should fail",
          createdAt: 1000,
          updatedAt: 1000,
        }),
      ).toThrow();
    });
  });
});
