import type { AuditLogEntry } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAuditLogStore } from "../audit-log-store.js";

function makeEntry(overrides?: Partial<AuditLogEntry>): AuditLogEntry {
  return {
    id: crypto.randomUUID(),
    taskId: "task-1",
    action: "approve",
    boundary: "work",
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

describe("InMemoryAuditLogStore", () => {
  it("empty store returns empty array", () => {
    const store = new InMemoryAuditLogStore();
    expect(store.list()).toEqual([]);
  });

  it("append() adds entries and list() returns them in order", () => {
    const store = new InMemoryAuditLogStore();
    const e1 = makeEntry({ id: "a1", action: "approve" });
    const e2 = makeEntry({ id: "a2", action: "reject" });
    const e3 = makeEntry({ id: "a3", action: "dispatch" });

    store.append(e1);
    store.append(e2);
    store.append(e3);

    const result = store.list({ limit: 100 });
    expect(result).toHaveLength(3);
    expect(result[0].id).toBe("a1");
    expect(result[1].id).toBe("a2");
    expect(result[2].id).toBe("a3");
  });

  it("list() with taskId filter returns only matching entries", () => {
    const store = new InMemoryAuditLogStore();
    store.append(makeEntry({ id: "a1", taskId: "task-1" }));
    store.append(makeEntry({ id: "a2", taskId: "task-2" }));
    store.append(makeEntry({ id: "a3", taskId: "task-1" }));

    const result = store.list({ taskId: "task-2", limit: 100 });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("a2");
  });

  it("list() with boundary filter returns only matching entries", () => {
    const store = new InMemoryAuditLogStore();
    store.append(makeEntry({ id: "a1", boundary: "work" }));
    store.append(makeEntry({ id: "a2", boundary: "private" }));
    store.append(makeEntry({ id: "a3", boundary: "work" }));

    const result = store.list({ boundary: "private", limit: 100 });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("a2");
  });

  it("list() with limit returns at most N entries (from the tail)", () => {
    const store = new InMemoryAuditLogStore();
    for (let i = 0; i < 10; i++) {
      store.append(makeEntry({ id: `a${i}` }));
    }

    const result = store.list({ limit: 3 });
    expect(result).toHaveLength(3);
    // slice(-3) means last 3 entries: a7, a8, a9
    expect(result[0].id).toBe("a7");
    expect(result[1].id).toBe("a8");
    expect(result[2].id).toBe("a9");
  });

  it("list() defaults to limit 50 when not specified", () => {
    const store = new InMemoryAuditLogStore();
    for (let i = 0; i < 60; i++) {
      store.append(makeEntry({ id: `a${i}` }));
    }

    const result = store.list();
    expect(result).toHaveLength(50);
    // Should be the last 50 entries (a10 through a59)
    expect(result[0].id).toBe("a10");
    expect(result[49].id).toBe("a59");
  });

  it("store caps at maxEntries (1000), dropping oldest", () => {
    const store = new InMemoryAuditLogStore();
    for (let i = 0; i < 1005; i++) {
      store.append(makeEntry({ id: `a${i}` }));
    }

    // After 1005 inserts, oldest 5 should be dropped
    const result = store.list({ limit: 1000 });
    expect(result).toHaveLength(1000);
    // First entry should be a5 (a0..a4 were dropped)
    expect(result[0].id).toBe("a5");
    expect(result[999].id).toBe("a1004");
  });

  it("list() combines taskId and boundary filters", () => {
    const store = new InMemoryAuditLogStore();
    store.append(makeEntry({ id: "a1", taskId: "task-1", boundary: "work" }));
    store.append(makeEntry({ id: "a2", taskId: "task-1", boundary: "private" }));
    store.append(makeEntry({ id: "a3", taskId: "task-2", boundary: "work" }));

    const result = store.list({
      taskId: "task-1",
      boundary: "work",
      limit: 100,
    });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("a1");
  });
});
