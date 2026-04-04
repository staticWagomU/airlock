import type { AuditLogEntry } from "@symphony/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ApiDeps, createApp } from "../api.js";
import { InMemoryAuditLogStore } from "../audit-log-store.js";
import type { Orchestrator } from "../orchestrator.js";
import type { TaskMarkdownManager } from "../task-markdown-manager.js";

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

function createBaseDeps(
  auditLogStore?: InMemoryAuditLogStore,
): ApiDeps {
  return {
    orchestrator: {
      getSnapshot: vi.fn().mockReturnValue({
        pollIntervalMs: 5000,
        maxConcurrentAgents: 10,
        running: {},
        claimed: [],
        retryAttempts: {},
        pendingTriage: [],
        awaitingDecision: [],
        tokenTotals: { input: 0, output: 0, total: 0 },
        timestamp: "2026-01-01T00:00:00.000Z",
        completed: [],
        codexTotals: {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          secondsRunning: 0,
        },
        codexRateLimits: null,
      }),
      handleTriageDecision: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      getAuditLogStore: vi.fn().mockReturnValue(auditLogStore ?? undefined),
      recordAudit: vi.fn(),
    } as unknown as Orchestrator,
    taskManager: {
      listTasks: vi.fn().mockResolvedValue([]),
      createTaskFromTaskPacket: vi.fn(),
    } as unknown as TaskMarkdownManager,
    tasksDir: "/tmp/tasks",
    agentRunnerType: "mock",
  };
}

describe("GET /api/v1/audit-log", () => {
  let store: InMemoryAuditLogStore;
  let deps: ApiDeps;

  beforeEach(() => {
    store = new InMemoryAuditLogStore();
    deps = createBaseDeps(store);
  });

  it("returns empty array when no audit entries exist", async () => {
    const app = createApp(deps);
    const res = await app.request("/api/v1/audit-log");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, entries: [] });
  });

  it("returns entries filtered by taskId query param", async () => {
    store.append(makeEntry({ id: "e1", taskId: "task-1" }));
    store.append(makeEntry({ id: "e2", taskId: "task-2" }));
    store.append(makeEntry({ id: "e3", taskId: "task-1" }));

    const app = createApp(deps);
    const res = await app.request("/api/v1/audit-log?taskId=task-2");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].id).toBe("e2");
  });

  it("returns entries filtered by boundary query param", async () => {
    store.append(makeEntry({ id: "e1", boundary: "work" }));
    store.append(makeEntry({ id: "e2", boundary: "private" }));
    store.append(makeEntry({ id: "e3", boundary: "work" }));

    const app = createApp(deps);
    const res = await app.request("/api/v1/audit-log?boundary=private");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].id).toBe("e2");
  });

  it("respects limit query param", async () => {
    for (let i = 0; i < 10; i++) {
      store.append(makeEntry({ id: `e${i}` }));
    }

    const app = createApp(deps);
    const res = await app.request("/api/v1/audit-log?limit=3");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.entries).toHaveLength(3);
    // slice(-3) returns the last 3
    expect(body.entries[0].id).toBe("e7");
    expect(body.entries[1].id).toBe("e8");
    expect(body.entries[2].id).toBe("e9");
  });

  it("returns proper JSON structure { ok: true, entries: [...] }", async () => {
    store.append(makeEntry({ id: "e1", action: "dispatch", boundary: "work" }));

    const app = createApp(deps);
    const res = await app.request("/api/v1/audit-log");

    expect(res.status).toBe(200);
    const body = await res.json();

    // Verify top-level structure
    expect(body).toHaveProperty("ok", true);
    expect(body).toHaveProperty("entries");
    expect(Array.isArray(body.entries)).toBe(true);

    // Verify entry shape
    const entry = body.entries[0];
    expect(entry).toHaveProperty("id", "e1");
    expect(entry).toHaveProperty("taskId");
    expect(entry).toHaveProperty("action", "dispatch");
    expect(entry).toHaveProperty("boundary", "work");
    expect(entry).toHaveProperty("timestamp");
  });

  it("returns empty entries when audit log store is not configured", async () => {
    const depsWithoutStore = createBaseDeps(undefined);
    const app = createApp(depsWithoutStore);
    const res = await app.request("/api/v1/audit-log");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, entries: [] });
  });

  it("ignores invalid boundary query param (treats as undefined)", async () => {
    store.append(makeEntry({ id: "e1", boundary: "work" }));
    store.append(makeEntry({ id: "e2", boundary: "private" }));

    const app = createApp(deps);
    const res = await app.request("/api/v1/audit-log?boundary=invalid");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    // Invalid boundary is treated as undefined, so no boundary filter applied
    expect(body.entries).toHaveLength(2);
  });
});
