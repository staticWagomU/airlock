import type {
  AmbientTask,
  ExecutorResult,
  LongTermMemoryEntry,
  MemoryEntry,
  MemoryStore,
  Run,
  RuntimeSnapshot,
  ShortTermMemoryEntry,
  SubAgentTask,
  TaskMarkdown,
  TaskPacket,
} from "@airlock/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ApiDeps, createApp } from "../api.js";
import {
  MockConnectorRegistry,
  MockReadOnlyConnectorSource,
} from "../index.js";
import type { Orchestrator } from "../orchestrator.js";
import type { SubAgentManager } from "../sub-agent-manager.js";
import type { TaskMarkdownManager } from "../task-markdown-manager.js";

const sampleSnapshot: RuntimeSnapshot = {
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
};

const sampleTask: TaskMarkdown = {
  id: "task-001",
  source_line: "Test task",
  state: "pending_triage",
  mode: "ai",
  repo: "test-repo",
  host: "",
  agent: "",
  priority: 0,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  workspace: "",
  branch: "",
  blocked_by: [],
  retry_count: 0,
  lease_token: null,
};

function createMockDeps(): ApiDeps {
  return {
    orchestrator: {
      getSnapshot: vi.fn().mockReturnValue(sampleSnapshot),
      handleTriageDecision: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
    } as unknown as Orchestrator,
    taskManager: {
      listTasks: vi.fn().mockResolvedValue([sampleTask]),
      createTaskFromTaskPacket: vi.fn().mockResolvedValue({
        ...sampleTask,
        id: "packet-task-1",
        state: "unclaimed",
      }),
    } as unknown as TaskMarkdownManager,
    tasksDir: "/tmp/tasks",
    agentRunnerType: "mock",
  };
}

describe("API", () => {
  let deps: ApiDeps;

  beforeEach(() => {
    deps = createMockDeps();
  });

  describe("GET /api/v1/state", () => {
    it("should return runtime snapshot", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/state");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.pollIntervalMs).toBe(5000);
      expect(body.maxConcurrentAgents).toBe(10);
    });

    it("should return 500 on error", async () => {
      (
        deps.orchestrator.getSnapshot as ReturnType<typeof vi.fn>
      ).mockImplementation(() => {
        throw new Error("Internal error");
      });
      const app = createApp(deps);
      const res = await app.request("/api/v1/state");

      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toBeDefined();
    });
  });

  describe("Read-only connector endpoints", () => {
    it("lists configured read-only connectors", async () => {
      const connectorConfigStore = {
        list: vi.fn().mockReturnValue([
          {
            id: "work-email-default",
            connector: "email",
            boundary: "work",
            accountId: "work-email-primary",
            label: "Work Email",
            enabled: true,
            modes: ["read", "draft"],
            source: "default",
          },
        ]),
        upsert: vi.fn(),
        replace: vi.fn(),
      };
      const app = createApp({
        ...deps,
        connectorRegistry: new MockConnectorRegistry(),
        connectorConfigStore,
      });

      const res = await app.request(
        "/api/v1/connectors/read-only?boundary=work",
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.connectors.length).toBeGreaterThan(0);
      expect(body.connectors[0].accountIds).toContain("work-email-primary");
    });

    it("ingests records from a read-only connector source", async () => {
      const ambientStore = new (
        await import("../ambient-store.js")
      ).InMemoryAmbientStore();
      const connectorConfigStore = {
        list: vi.fn().mockReturnValue([
          {
            id: "work-email-default",
            connector: "email",
            boundary: "work",
            accountId: "work-email-primary",
            label: "Work Email",
            enabled: true,
            modes: ["read", "draft"],
            source: "default",
          },
        ]),
        upsert: vi.fn(),
        replace: vi.fn(),
      };
      const app = createApp({
        ...deps,
        ambientStore,
        connectorRegistry: new MockConnectorRegistry(),
        connectorConfigStore,
        readOnlyConnectorSource: new MockReadOnlyConnectorSource([
          {
            id: "email-1",
            kind: "email",
            accountId: "work-email-primary",
            capturedAt: "2026-04-03T00:00:00Z",
            text: "Review release note and summarize response points",
            title: "Release note",
          },
        ]),
      });

      const res = await app.request(
        "/api/v1/connectors/read-only/email/ingest",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId: "work-email-primary" }),
        },
      );

      expect(res.status).toBe(202);
      const body = await res.json();
      expect(body.ingested).toHaveLength(1);
      expect(ambientStore.listTasks("work")).toHaveLength(1);
    });

    it("rejects ingest when connector configuration is disabled", async () => {
      const ambientStore = new (
        await import("../ambient-store.js")
      ).InMemoryAmbientStore();
      const connectorConfigStore = {
        list: vi.fn().mockReturnValue([
          {
            id: "work-email-default",
            connector: "email",
            boundary: "work",
            accountId: "work-email-primary",
            label: "Work Email",
            enabled: false,
            modes: ["read"],
            source: "default",
          },
        ]),
        upsert: vi.fn(),
        replace: vi.fn(),
      };
      const app = createApp({
        ...deps,
        ambientStore,
        connectorRegistry: new MockConnectorRegistry(),
        connectorConfigStore,
        readOnlyConnectorSource: new MockReadOnlyConnectorSource(),
      });

      const res = await app.request(
        "/api/v1/connectors/read-only/email/ingest",
        {
          method: "POST",
        },
      );

      expect(res.status).toBe(400);
    });
  });

  describe("Ambient control-plane endpoint", () => {
    it("returns ambient control-plane snapshot", async () => {
      const ambientStore = new (
        await import("../ambient-store.js")
      ).InMemoryAmbientStore();
      ambientStore.saveTask({
        id: "ambient-1",
        boundary: "work",
        source: {
          kind: "todo_text",
          sourceId: "todo:1",
          capturedAt: "2026-01-01T00:00:00.000Z",
        },
        original: { text: "Reply draft" },
        state: { kind: "enriched", approvalStatus: "needs_review" },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 0.7,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        audit: {
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      });
      const connectorConfigStore = {
        list: vi.fn().mockReturnValue([
          {
            id: "work-email-default",
            connector: "email",
            boundary: "work",
            accountId: "work-email-primary",
            label: "Work Email",
            enabled: true,
            modes: ["read", "draft"],
            source: "default",
          },
        ]),
        upsert: vi.fn(),
        replace: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore, connectorConfigStore });
      const res = await app.request(
        "/api/v1/ambient/control-plane?boundary=work",
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.selectedBoundary).toBe("work");
      expect(body.ambientTasks).toHaveLength(1);
      expect(body.connectorConfigurations).toHaveLength(1);
      expect(body.approvalQueue).toHaveLength(1);
    });
  });

  describe("Connector configuration endpoints", () => {
    it("lists connector configurations", async () => {
      const connectorConfigStore = {
        list: vi.fn().mockReturnValue([
          {
            id: "work-email-default",
            connector: "email",
            boundary: "work",
            accountId: "work-email-primary",
            label: "Work Email",
            enabled: true,
            modes: ["read", "draft"],
            source: "default",
          },
        ]),
        upsert: vi.fn(),
        replace: vi.fn(),
      };

      const app = createApp({ ...deps, connectorConfigStore });
      const res = await app.request(
        "/api/v1/connectors/configurations?boundary=work",
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.configurations).toHaveLength(1);
      expect(connectorConfigStore.list).toHaveBeenCalledWith("work");
    });

    it("upserts connector configuration", async () => {
      const connectorConfigStore = {
        list: vi.fn(),
        upsert: vi.fn().mockImplementation((configuration) => configuration),
        replace: vi.fn(),
      };

      const app = createApp({ ...deps, connectorConfigStore });
      const res = await app.request("/api/v1/connectors/configurations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "work-email-default",
          connector: "email",
          boundary: "work",
          accountId: "work-email-primary",
          label: "Work Email",
          enabled: true,
          modes: ["read", "draft"],
          source: "user",
        }),
      });

      expect(res.status).toBe(200);
      expect(connectorConfigStore.upsert).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/v1/tasks", () => {
    it("should return task list", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tasks).toHaveLength(1);
      expect(body.tasks[0].id).toBe("task-001");
    });

    it("should return 500 on error", async () => {
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockRejectedValue(new Error("Read error"));
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks");

      expect(res.status).toBe(500);
    });
  });

  describe("POST /api/v1/tasks/:id/approve", () => {
    it("should approve a task", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/approve", {
        method: "POST",
      });

      expect(res.status).toBe(200);
      expect(deps.orchestrator.handleTriageDecision).toHaveBeenCalledWith(
        "task-001",
        "approve",
      );
    });

    it("should return 404 on invalid task", async () => {
      (
        deps.orchestrator.handleTriageDecision as ReturnType<typeof vi.fn>
      ).mockRejectedValue(new Error("No pending decision"));
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/invalid/approve", {
        method: "POST",
      });

      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error).toContain("No pending decision");
    });
  });

  describe("POST /api/v1/tasks/:id/reject", () => {
    it("should reject a task", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/reject", {
        method: "POST",
      });

      expect(res.status).toBe(200);
      expect(deps.orchestrator.handleTriageDecision).toHaveBeenCalledWith(
        "task-001",
        "reject",
      );
    });
  });

  describe("POST /api/v1/tasks/:id/hold", () => {
    it("should hold a task", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/hold", {
        method: "POST",
      });

      expect(res.status).toBe(200);
      expect(deps.orchestrator.handleTriageDecision).toHaveBeenCalledWith(
        "task-001",
        "hold",
      );
    });
  });

  describe("POST /api/v1/tasks/:id/reassign", () => {
    it("should reassign a task with valid mode", async () => {
      (deps.orchestrator as unknown as Record<string, unknown>).reassignTask =
        vi.fn().mockResolvedValue(undefined);
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ai" }),
      });

      expect(res.status).toBe(200);
      expect(
        (
          deps.orchestrator as unknown as Record<
            string,
            ReturnType<typeof vi.fn>
          >
        ).reassignTask,
      ).toHaveBeenCalledWith("task-001", "ai");
    });

    it("should return 400 for missing mode", async () => {
      (deps.orchestrator as unknown as Record<string, unknown>).reassignTask =
        vi.fn().mockResolvedValue(undefined);
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(400);
    });

    it("should return 400 for invalid mode", async () => {
      (deps.orchestrator as unknown as Record<string, unknown>).reassignTask =
        vi.fn().mockResolvedValue(undefined);
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "bot" }),
      });

      expect(res.status).toBe(400);
    });

    it("should return 404 for non-existent task", async () => {
      (deps.orchestrator as unknown as Record<string, unknown>).reassignTask =
        vi.fn().mockRejectedValue(new Error("Task not found: bad-id"));
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/bad-id/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ai" }),
      });

      expect(res.status).toBe(404);
    });

    it("should return 400 for task in non-reassignable state", async () => {
      (deps.orchestrator as unknown as Record<string, unknown>).reassignTask =
        vi.fn().mockRejectedValue(new Error("Cannot reassign task in state"));
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/reassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "human" }),
      });

      expect(res.status).toBe(400);
    });
  });

  describe("POST /api/v1/refresh", () => {
    it("should trigger a refresh and return 202", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/refresh", {
        method: "POST",
      });

      expect(res.status).toBe(202);
      expect(deps.orchestrator.refresh).toHaveBeenCalled();
    });

    it("should return 202 even when refresh fails (fire-and-forget)", async () => {
      (deps.orchestrator.refresh as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("Refresh failed"),
      );
      const app = createApp(deps);
      const res = await app.request("/api/v1/refresh", {
        method: "POST",
      });

      // Fire-and-forget: the error is caught internally, response is still 202
      expect(res.status).toBe(202);
    });

    it("should return 202 Accepted for refresh", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/refresh", {
        method: "POST",
      });

      expect(res.status).toBe(202);
      const body = await res.json();
      expect(body.ok).toBe(true);
    });
  });

  describe("POST /api/v1/tasks/:id/approve - edge cases", () => {
    it("should return 404 for non-existent task ID", async () => {
      (
        deps.orchestrator.handleTriageDecision as ReturnType<typeof vi.fn>
      ).mockRejectedValue(
        new Error("No pending decision for task nonexistent"),
      );
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/nonexistent/approve", {
        method: "POST",
      });

      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error).toContain("No pending decision");
    });

    it("should return 400 for invalid request body", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/task-001/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{ invalid json",
      });

      expect(res.status).toBe(400);
    });
  });

  describe("GET /api/v1/state - format validation", () => {
    it("should return a RuntimeSnapshot with all required fields", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/state");

      expect(res.status).toBe(200);
      const body = await res.json();

      // Verify all RuntimeSnapshot fields exist
      expect(body).toHaveProperty("pollIntervalMs");
      expect(body).toHaveProperty("maxConcurrentAgents");
      expect(body).toHaveProperty("running");
      expect(body).toHaveProperty("claimed");
      expect(body).toHaveProperty("retryAttempts");
      expect(body).toHaveProperty("pendingTriage");
      expect(body).toHaveProperty("awaitingDecision");
      expect(body).toHaveProperty("tokenTotals");
      expect(body).toHaveProperty("timestamp");

      // Verify types
      expect(typeof body.pollIntervalMs).toBe("number");
      expect(typeof body.maxConcurrentAgents).toBe("number");
      expect(typeof body.running).toBe("object");
      expect(Array.isArray(body.claimed)).toBe(true);
      expect(typeof body.retryAttempts).toBe("object");
      expect(Array.isArray(body.pendingTriage)).toBe(true);
      expect(Array.isArray(body.awaitingDecision)).toBe(true);
      expect(body.tokenTotals).toHaveProperty("input");
      expect(body.tokenTotals).toHaveProperty("output");
      expect(body.tokenTotals).toHaveProperty("total");
      expect(typeof body.timestamp).toBe("string");
    });
  });

  describe("CORS headers", () => {
    it("should include CORS headers in responses", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/state", {
        headers: { Origin: "http://localhost:3000" },
      });

      expect(res.headers.get("Access-Control-Allow-Origin")).toBeDefined();
    });

    it("should handle preflight OPTIONS requests", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/state", {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:3000",
          "Access-Control-Request-Method": "GET",
        },
      });

      // Should return 200 or 204 for preflight
      expect(res.status).toBeLessThanOrEqual(204);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeDefined();
      expect(res.headers.get("Access-Control-Allow-Methods")).toBeDefined();
    });
  });

  describe("GET /api/v1/tasks - empty list", () => {
    it("should return empty array when no tasks exist", async () => {
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tasks).toEqual([]);
      expect(body.tasks).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // SubAgent endpoints
  // ---------------------------------------------------------------------------

  describe("GET /api/v1/sub-agents", () => {
    it("should return 404 when SubAgentManager not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/sub-agents");
      expect(res.status).toBe(404);
    });

    it("should return sub-agents list", async () => {
      const sampleSubAgent: SubAgentTask = {
        id: "sa-1",
        parentTaskId: "task-001",
        prompt: "Fix linting",
        status: "running",
        startedAt: "2026-01-01T00:00:00.000Z",
      };
      const mockManager = {
        list: vi.fn().mockReturnValue([sampleSubAgent]),
        getResult: vi.fn(),
      } as unknown as SubAgentManager;

      const depsWithSub = { ...deps, subAgentManager: mockManager };
      const app = createApp(depsWithSub);
      const res = await app.request("/api/v1/sub-agents");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.subAgents).toHaveLength(1);
      expect(body.subAgents[0].id).toBe("sa-1");
    });
  });

  describe("GET /api/v1/sub-agents/:id", () => {
    it("should return 404 when SubAgentManager not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/sub-agents/sa-1");
      expect(res.status).toBe(404);
    });

    it("should return 404 for non-existent sub-agent", async () => {
      const mockManager = {
        list: vi.fn(),
        getResult: vi.fn().mockReturnValue(undefined),
      } as unknown as SubAgentManager;

      const depsWithSub = { ...deps, subAgentManager: mockManager };
      const app = createApp(depsWithSub);
      const res = await app.request("/api/v1/sub-agents/sa-999");

      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error).toContain("not found");
    });

    it("should return sub-agent result", async () => {
      const sampleSubAgent: SubAgentTask = {
        id: "sa-1",
        parentTaskId: "task-001",
        prompt: "Fix linting",
        status: "completed",
        result: "Done",
        startedAt: "2026-01-01T00:00:00.000Z",
        completedAt: "2026-01-01T00:01:00.000Z",
      };
      const mockManager = {
        list: vi.fn(),
        getResult: vi.fn().mockReturnValue(sampleSubAgent),
      } as unknown as SubAgentManager;

      const depsWithSub = { ...deps, subAgentManager: mockManager };
      const app = createApp(depsWithSub);
      const res = await app.request("/api/v1/sub-agents/sa-1");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.id).toBe("sa-1");
      expect(body.status).toBe("completed");
    });
  });

  // ---------------------------------------------------------------------------
  // Memory endpoints
  // ---------------------------------------------------------------------------

  describe("GET /api/v1/memory", () => {
    it("should return 404 when MemoryStore not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/memory");
      expect(res.status).toBe(404);
    });

    it("should return memory entries list", async () => {
      const sampleEntry: MemoryEntry = {
        key: "test-key",
        value: "test-value",
        createdAt: 1704067200000,
        updatedAt: 1704067200000,
      };
      const mockStore = {
        list: vi.fn().mockReturnValue([sampleEntry]),
        get: vi.fn(),
        delete: vi.fn(),
        save: vi.fn(),
        toMarkdown: vi.fn(),
      } as unknown as MemoryStore;

      const depsWithMem = { ...deps, memoryStore: mockStore };
      const app = createApp(depsWithMem);
      const res = await app.request("/api/v1/memory");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.entries).toHaveLength(1);
      expect(body.entries[0].key).toBe("test-key");
    });
  });

  describe("GET /api/v1/memory/:key", () => {
    it("should return 404 when MemoryStore not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/memory/test-key");
      expect(res.status).toBe(404);
    });

    it("should return 404 for non-existent key", async () => {
      const mockStore = {
        list: vi.fn(),
        get: vi.fn().mockReturnValue(undefined),
        delete: vi.fn(),
        save: vi.fn(),
        toMarkdown: vi.fn(),
      } as unknown as MemoryStore;

      const depsWithMem = { ...deps, memoryStore: mockStore };
      const app = createApp(depsWithMem);
      const res = await app.request("/api/v1/memory/missing-key");

      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error).toContain("not found");
    });

    it("should return memory entry by key", async () => {
      const sampleEntry: MemoryEntry = {
        key: "test-key",
        value: "test-value",
        createdAt: 1704067200000,
        updatedAt: 1704067200000,
      };
      const mockStore = {
        list: vi.fn(),
        get: vi.fn().mockReturnValue(sampleEntry),
        delete: vi.fn(),
        save: vi.fn(),
        toMarkdown: vi.fn(),
      } as unknown as MemoryStore;

      const depsWithMem = { ...deps, memoryStore: mockStore };
      const app = createApp(depsWithMem);
      const res = await app.request("/api/v1/memory/test-key");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.key).toBe("test-key");
      expect(body.value).toBe("test-value");
    });
  });

  describe("DELETE /api/v1/memory/:key", () => {
    it("should return 404 when MemoryStore not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/memory/test-key", {
        method: "DELETE",
      });
      expect(res.status).toBe(404);
    });

    it("should return 404 for non-existent key", async () => {
      const mockStore = {
        list: vi.fn(),
        get: vi.fn(),
        delete: vi.fn().mockReturnValue(false),
        save: vi.fn(),
        toMarkdown: vi.fn(),
      } as unknown as MemoryStore;

      const depsWithMem = { ...deps, memoryStore: mockStore };
      const app = createApp(depsWithMem);
      const res = await app.request("/api/v1/memory/missing-key", {
        method: "DELETE",
      });

      expect(res.status).toBe(404);
    });

    it("should delete memory entry", async () => {
      const mockStore = {
        list: vi.fn(),
        get: vi.fn(),
        delete: vi.fn().mockReturnValue(true),
        save: vi.fn(),
        toMarkdown: vi.fn(),
      } as unknown as MemoryStore;

      const depsWithMem = { ...deps, memoryStore: mockStore };
      const app = createApp(depsWithMem);
      const res = await app.request("/api/v1/memory/test-key", {
        method: "DELETE",
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(mockStore.delete).toHaveBeenCalledWith("test-key");
    });
  });

  describe("GET /api/v1/ambient/tasks", () => {
    it("should return 404 when AmbientStore not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/ambient/tasks");
      expect(res.status).toBe(404);
    });

    it("should return ambient tasks list", async () => {
      const sampleAmbientTask: AmbientTask = {
        id: "ambient-001",
        boundary: "work",
        source: {
          kind: "todo_text",
          sourceId: "todo:1",
          capturedAt: "2026-01-01T00:00:00.000Z",
        },
        original: {
          text: "Reply draft",
        },
        state: {
          kind: "enriched",
          approvalStatus: "needs_review",
        },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 0.7,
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
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      };
      const ambientStore = {
        listTasks: vi.fn().mockReturnValue([sampleAmbientTask]),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/tasks?boundary=work");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tasks).toHaveLength(1);
      expect(body.tasks[0].id).toBe("ambient-001");
      expect(ambientStore.listTasks).toHaveBeenCalledWith("work");
    });

    it("should reject invalid boundary query", async () => {
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/tasks?boundary=bad");

      expect(res.status).toBe(400);
    });

    it("should ingest ambient tasks from free-form text", async () => {
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/tasks/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: "Reply to thread @work\nPersonal errand @private",
        }),
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.tasks).toHaveLength(2);
      expect(body.tasks[0].boundary).toBe("work");
      expect(body.tasks[1].boundary).toBe("private");
      expect(ambientStore.saveTask).toHaveBeenCalledTimes(2);
      expect(ambientStore.saveShortTermMemory).toHaveBeenCalledTimes(2);
    });

    it("should route ambient ingest using metadata when text is ambiguous", async () => {
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/tasks/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: "Latest thread update",
          connector: "line_works",
          accountId: "work-line-works-primary",
        }),
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tasks[0].boundary).toBe("work");
      expect(body.tasks[0].source.kind).toBe("line_works");
    });

    it("should accept explicit harness kind for ambient ingest", async () => {
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/tasks/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: "Improve Airlock harness checks",
          boundary: "private",
          kind: "harness",
        }),
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tasks[0].kind).toBe("harness");
    });

    it("should reject invalid ambient ingest payloads", async () => {
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/tasks/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: "" }),
      });

      expect(res.status).toBe(400);
    });

    it("should approve an ambient task with explicit boundary", async () => {
      const sampleAmbientTask: AmbientTask = {
        id: "ambient-approve-1",
        boundary: "ambiguous",
        source: {
          kind: "todo_text",
          sourceId: "todo:approve",
          capturedAt: "2026-01-01T00:00:00.000Z",
        },
        original: { text: "Need routing" },
        state: {
          kind: "awaiting_review",
          approvalStatus: "needs_review",
        },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 0.4,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        audit: {
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      };
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn().mockReturnValue(sampleAmbientTask),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request(
        "/api/v1/ambient/tasks/ambient-approve-1/approve",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ boundary: "work" }),
        },
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.task.boundary).toBe("work");
      expect(body.task.state.approvalStatus).toBe("auto");
    });

    it("should reject approving ambiguous tasks without boundary", async () => {
      const sampleAmbientTask: AmbientTask = {
        id: "ambient-approve-2",
        boundary: "ambiguous",
        source: {
          kind: "todo_text",
          sourceId: "todo:approve2",
          capturedAt: "2026-01-01T00:00:00.000Z",
        },
        original: { text: "Need routing" },
        state: {
          kind: "awaiting_review",
          approvalStatus: "needs_review",
        },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 0.4,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        audit: {
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      };
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn().mockReturnValue(sampleAmbientTask),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request(
        "/api/v1/ambient/tasks/ambient-approve-2/approve",
        {
          method: "POST",
        },
      );

      expect(res.status).toBe(400);
    });

    it("should route ingest using metadata signals", async () => {
      const ambientStore = new (
        await import("../ambient-store.js")
      ).InMemoryAmbientStore();
      const app = createApp({ ...deps, ambientStore });

      const res = await app.request("/api/v1/ambient/tasks/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: "Read the latest thread",
          connector: "email",
          accountId: "work-email-primary",
        }),
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tasks[0].boundary).toBe("work");
      expect(body.tasks[0].source.kind).toBe("email");
    });

    it("should dispatch an ambient task through executor queue", async () => {
      const ambientStore = new (
        await import("../ambient-store.js")
      ).InMemoryAmbientStore();
      ambientStore.saveTask({
        id: "ambient-dispatch-1",
        boundary: "work",
        source: {
          kind: "todo_text",
          sourceId: "todo:dispatch",
          capturedAt: "2026-01-01T00:00:00.000Z",
        },
        original: { text: "Implement feature", title: "Implement feature" },
        state: {
          kind: "enriched",
          approvalStatus: "auto",
        },
        enrichment: {
          summary: "Implement feature and tests",
          nextActions: ["implement", "test", "verify"],
          relatedLinks: [],
          confidence: 0.8,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        audit: {
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      });
      const executorQueue = {
        enqueue: vi.fn(),
        listPackets: vi.fn().mockReturnValue([]),
        saveResult: vi.fn(),
        listResults: vi.fn().mockReturnValue([]),
      };

      const app = createApp({ ...deps, ambientStore, executorQueue });
      const res = await app.request(
        "/api/v1/ambient/tasks/ambient-dispatch-1/dispatch",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            repoPath: "/tmp/repo",
            branch: "feature/ambient",
          }),
        },
      );

      expect(res.status).toBe(202);
      const body = await res.json();
      expect(body.task.state.kind).toBe("dispatched");
      expect(body.packet.repo.path).toBe("/tmp/repo");
      expect(executorQueue.enqueue).toHaveBeenCalledTimes(1);
      expect(deps.orchestrator.refresh).toHaveBeenCalled();
    });

    it("rejects ambient dispatch when runtime runner is not allowed", async () => {
      const ambientStore = new (
        await import("../ambient-store.js")
      ).InMemoryAmbientStore();
      ambientStore.saveTask({
        id: "ambient-dispatch-2",
        boundary: "work",
        source: {
          kind: "todo_text",
          sourceId: "todo:dispatch2",
          capturedAt: "2026-01-01T00:00:00.000Z",
        },
        original: { text: "Implement feature", title: "Implement feature" },
        state: { kind: "enriched", approvalStatus: "auto" },
        enrichment: {
          summary: "Implement feature and tests",
          nextActions: ["implement", "test", "verify"],
          relatedLinks: [],
          confidence: 0.8,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        audit: {
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      });
      const executorQueue = {
        enqueue: vi.fn(),
        listPackets: vi.fn().mockReturnValue([]),
        saveResult: vi.fn(),
        listResults: vi.fn().mockReturnValue([]),
      };

      const app = createApp({
        ...deps,
        ambientStore,
        executorQueue,
        agentRunnerType: "claude-code",
      });
      const res = await app.request(
        "/api/v1/ambient/tasks/ambient-dispatch-2/dispatch",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            repoPath: "/tmp/repo",
            branch: "feature/ambient",
          }),
        },
      );

      expect(res.status).toBe(400);
    });
  });

  describe("GET /api/v1/ambient/runs", () => {
    const sampleRun: Run = {
      executorKind: "ssh-pc",
      runId: "run-1",
      startedAt: "2026-05-01T00:00:00.000Z",
      state: "running",
      taskId: "ambient-1",
      updatedAt: "2026-05-01T00:01:00.000Z",
    };

    it("returns active ambient runs", async () => {
      const runStore = {
        listActive: vi.fn().mockResolvedValue([sampleRun]),
        listByTask: vi.fn(),
        get: vi.fn(),
      };
      const app = createApp({ ...deps, runStore });

      const res = await app.request("/api/v1/ambient/runs?boundary=work");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.runs).toHaveLength(1);
      expect(runStore.listActive).toHaveBeenCalledWith("work");
    });

    it("returns runs for a task when taskId is provided", async () => {
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn().mockResolvedValue([sampleRun]),
        get: vi.fn(),
      };
      const app = createApp({ ...deps, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs?boundary=work&taskId=ambient-1",
      );

      expect(res.status).toBe(200);
      expect(runStore.listByTask).toHaveBeenCalledWith("work", "ambient-1");
    });

    it("returns ambient run detail", async () => {
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(sampleRun),
      };
      const app = createApp({ ...deps, runStore });

      const res = await app.request("/api/v1/ambient/runs/run-1?boundary=work");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.run.runId).toBe("run-1");
      expect(runStore.get).toHaveBeenCalledWith("work", "run-1");
    });

    it("returns 404 for missing run detail", async () => {
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(undefined),
      };
      const app = createApp({ ...deps, runStore });

      const res = await app.request("/api/v1/ambient/runs/run-missing");

      expect(res.status).toBe(404);
    });

    it("stops ambient run through executor registry", async () => {
      const stop = vi.fn().mockResolvedValue(undefined);
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(sampleRun),
        update: vi.fn().mockResolvedValue(undefined),
      };
      const executorRegistry = {
        resolve: vi.fn().mockReturnValue({
          executor: { stop },
          ok: true,
        }),
      };
      const app = createApp({ ...deps, executorRegistry, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs/run-1/stop?boundary=work",
        {
          body: JSON.stringify({ reason: "user stop" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        },
      );

      expect(res.status).toBe(200);
      expect(stop).toHaveBeenCalledWith("run-1", "user stop");
      expect(runStore.update.mock.calls[0][1]).toMatchObject({
        lastFailureReason: "user stop",
        state: "cancelled",
      });
    });

    it("resumes ambient run through executor registry", async () => {
      const resume = vi.fn().mockResolvedValue(undefined);
      const stalledRun: Run = { ...sampleRun, state: "stalled" };
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(stalledRun),
        update: vi.fn().mockResolvedValue(undefined),
      };
      const executorRegistry = {
        resolve: vi.fn().mockReturnValue({
          executor: { resume },
          ok: true,
        }),
      };
      const app = createApp({ ...deps, executorRegistry, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs/run-1/resume?boundary=work",
        {
          body: JSON.stringify({ prompt: "Continue safely" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        },
      );

      expect(res.status).toBe(200);
      expect(resume).toHaveBeenCalledWith("run-1", "Continue safely");
      expect(runStore.update.mock.calls[0][1]).toMatchObject({
        state: "recovering",
      });
    });

    it("changes ambient run executor when run is not active", async () => {
      const queuedRun: Run = {
        ...sampleRun,
        executorKind: "ssh-pc",
        state: "queued",
      };
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(queuedRun),
        update: vi.fn().mockResolvedValue(undefined),
      };
      const executorRegistry = {
        resolve: vi.fn().mockReturnValue({
          executor: {},
          ok: true,
        }),
      };
      const app = createApp({ ...deps, executorRegistry, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs/run-1/executor?boundary=work",
        {
          body: JSON.stringify({ executorKind: "local-process" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        },
      );

      expect(res.status).toBe(200);
      expect(executorRegistry.resolve).toHaveBeenCalledWith({
        boundary: "work",
        kind: "local-process",
      });
      expect(runStore.update.mock.calls[0][1]).toMatchObject({
        executorKind: "local-process",
      });
    });

    it("rejects executor changes while run is active", async () => {
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(sampleRun),
        update: vi.fn(),
      };
      const executorRegistry = { resolve: vi.fn() };
      const app = createApp({ ...deps, executorRegistry, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs/run-1/executor?boundary=work",
        {
          body: JSON.stringify({ executorKind: "local-process" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        },
      );

      expect(res.status).toBe(400);
      expect(runStore.update).not.toHaveBeenCalled();
    });

    it("acknowledges blocked run blockers by cancelling the run", async () => {
      const blockedRun: Run = {
        ...sampleRun,
        lastFailureReason: "Blocked after 3 attempts",
        state: "blocked",
      };
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(blockedRun),
        update: vi.fn().mockResolvedValue(undefined),
      };
      const app = createApp({ ...deps, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs/run-1/blockers/ack?boundary=work",
        {
          body: JSON.stringify({ reason: "Reviewed on mobile" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        },
      );

      expect(res.status).toBe(200);
      expect(runStore.update.mock.calls[0][1]).toMatchObject({
        lastFailureReason: "Reviewed on mobile",
        state: "cancelled",
      });
    });

    it("rejects blocker acknowledgement for non-blocked runs", async () => {
      const runStore = {
        listActive: vi.fn(),
        listByTask: vi.fn(),
        get: vi.fn().mockResolvedValue(sampleRun),
        update: vi.fn(),
      };
      const app = createApp({ ...deps, runStore });

      const res = await app.request(
        "/api/v1/ambient/runs/run-1/blockers/ack?boundary=work",
        { method: "POST" },
      );

      expect(res.status).toBe(400);
      expect(runStore.update).not.toHaveBeenCalled();
    });

    it("returns ambient task links", async () => {
      const ambientStore = {
        getTask: vi.fn().mockReturnValue({
          audit: {
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-05-01T00:00:00.000Z",
          },
          boundary: "work",
          dispatch: { preferredExecution: "none" },
          enrichment: {
            confidence: 0.8,
            nextActions: [],
            relatedLinks: ["https://github.com/staticWagomU/airlock/pull/1"],
          },
          evidence: [],
          id: "ambient-1",
          kind: "coding",
          memoryRefs: { longTerm: [], shortTerm: [] },
          original: {
            rawPayloadRef: "https://github.com/staticWagomU/airlock/issues/1",
            text: "Task",
          },
          source: {
            capturedAt: "2026-05-01T00:00:00.000Z",
            kind: "github",
            sourceId: "github:staticWagomU/airlock#1",
          },
          state: { approvalStatus: "auto", kind: "enriched" },
        }),
      };
      const runStore = {
        listByTask: vi
          .fn()
          .mockResolvedValue([
            { ...sampleRun, executorRunHandle: "ssh-pc://mac/run-1" },
          ]),
      };
      const app = createApp({ ...deps, ambientStore, runStore });

      const res = await app.request("/api/v1/ambient/tasks/ambient-1/links");

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.links.map((link: { kind: string }) => link.kind)).toContain(
        "source",
      );
      expect(body.links.map((link: { kind: string }) => link.kind)).toContain(
        "run",
      );
    });
  });

  describe("GET /api/v1/ambient/memory/*", () => {
    it("should return short-term memory entries", async () => {
      const sampleEntry: ShortTermMemoryEntry = {
        id: "stm-1",
        boundary: "work",
        kind: "task_context",
        content: "recent context",
        sourceRefs: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        expiresAt: "2026-01-02T00:00:00.000Z",
      };
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn().mockReturnValue([sampleEntry]),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request(
        "/api/v1/ambient/memory/short-term?boundary=work",
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.entries).toHaveLength(1);
      expect(body.entries[0].id).toBe("stm-1");
    });

    it("should return long-term memory entries", async () => {
      const sampleEntry: LongTermMemoryEntry = {
        id: "ltm-1",
        boundary: "private",
        kind: "project_fact",
        fact: "personal repo",
        sourceRefs: [],
        observedCount: 1,
        promotedFrom: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      };
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn().mockReturnValue([sampleEntry]),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request(
        "/api/v1/ambient/memory/long-term?boundary=private",
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.entries).toHaveLength(1);
      expect(body.entries[0].id).toBe("ltm-1");
    });

    it("should create short-term memory entries", async () => {
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn(),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn(),
        saveLongTermMemory: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/memory/short-term", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boundary: "work",
          kind: "task_context",
          content: "recent task state",
          sourceRefs: ["ambient-1"],
          taskId: "ambient-1",
        }),
      });

      expect(res.status).toBe(201);
      expect(ambientStore.saveShortTermMemory).toHaveBeenCalledTimes(1);
      const body = await res.json();
      expect(body.entry.boundary).toBe("work");
    });

    it("should promote short-term memory entries", async () => {
      const sampleShortTerm: ShortTermMemoryEntry = {
        id: "stm-1",
        boundary: "work",
        kind: "task_context",
        content: "recent context",
        sourceRefs: ["ambient-1"],
        taskId: "ambient-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        expiresAt: "2026-01-02T00:00:00.000Z",
      };
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn().mockReturnValue([sampleShortTerm]),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn().mockReturnValue([]),
        saveLongTermMemory: vi.fn(),
        listPromotionCandidates: vi.fn().mockReturnValue([]),
        savePromotionCandidate: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/memory/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryIds: ["stm-1"],
          fact: "recent context is stable",
          kind: "rule_fact",
        }),
      });

      expect(res.status).toBe(201);
      expect(ambientStore.saveLongTermMemory).toHaveBeenCalledTimes(1);
      const body = await res.json();
      expect(body.entry.boundary).toBe("work");
      expect(body.entry.promotedFrom).toEqual(["stm-1"]);
    });

    it("should mark matching promotion candidate as approved", async () => {
      const sampleShortTerm: ShortTermMemoryEntry = {
        id: "stm-1",
        boundary: "work",
        kind: "task_context",
        content: "recent context",
        sourceRefs: ["ambient-1"],
        taskId: "ambient-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        expiresAt: "2026-01-02T00:00:00.000Z",
      };
      const candidate = {
        id: "pc-1",
        boundary: "work",
        entries: ["stm-1"],
        suggestedFact: "recent context is stable",
        suggestedKind: "rule_fact",
        confidence: 0.6,
        status: "pending",
        createdAt: "2026-01-01T00:00:00.000Z",
      } as const;
      const ambientStore = {
        listTasks: vi.fn(),
        getTask: vi.fn(),
        saveTask: vi.fn(),
        listShortTermMemory: vi.fn().mockReturnValue([sampleShortTerm]),
        saveShortTermMemory: vi.fn(),
        listLongTermMemory: vi.fn().mockReturnValue([]),
        saveLongTermMemory: vi.fn(),
        listPromotionCandidates: vi.fn().mockReturnValue([candidate]),
        savePromotionCandidate: vi.fn(),
      };

      const app = createApp({ ...deps, ambientStore });
      const res = await app.request("/api/v1/ambient/memory/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryIds: ["stm-1"],
          fact: "recent context is stable",
          kind: "rule_fact",
        }),
      });

      expect(res.status).toBe(201);
      expect(ambientStore.savePromotionCandidate).toHaveBeenCalledWith({
        ...candidate,
        status: "approved",
      });
    });
  });

  describe("Executor queue endpoints", () => {
    it("should return 404 when ExecutorQueue not configured", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/executor/packets");
      expect(res.status).toBe(404);
    });

    it("should accept and list task packets", async () => {
      const packet: TaskPacket = {
        packetId: "packet-1",
        boundary: "work",
        requester: "work_crew",
        executionTarget: "remote",
        repo: { path: "/tmp/repo" },
        objective: {
          title: "Investigate repo",
          description: "Investigate files",
          successCriteria: [],
        },
        context: {
          summary: "Investigate files",
          relevantFacts: [],
          relatedLinks: [],
        },
        memoryRefs: {
          shortTerm: [],
          longTerm: [],
        },
        permissions: {
          filesystem: "workspace_write",
          network: "limited",
          git: "branch_write",
          externalComms: "forbidden",
        },
        tools: {
          allow: ["codex"],
        },
        outputs: {
          requirePatch: true,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "ambient-1",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      };
      const executorQueue = {
        enqueue: vi.fn(),
        listPackets: vi.fn().mockReturnValue([packet]),
        saveResult: vi.fn(),
        listResults: vi.fn().mockReturnValue([]),
      };

      const app = createApp({ ...deps, executorQueue });
      const postRes = await app.request("/api/v1/executor/packets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(packet),
      });
      expect(postRes.status).toBe(202);
      expect(executorQueue.enqueue).toHaveBeenCalledWith(packet);
      expect(deps.taskManager.createTaskFromTaskPacket).toHaveBeenCalledWith(
        packet,
        "/tmp/tasks",
      );
      expect(deps.orchestrator.refresh).toHaveBeenCalled();

      const listRes = await app.request(
        "/api/v1/executor/packets?boundary=work",
      );
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.packets).toHaveLength(1);
    });

    it("rejects task packets when configured runner is not allowed", async () => {
      const packet: TaskPacket = {
        packetId: "packet-runtime-mismatch",
        boundary: "work",
        requester: "work_crew",
        executionTarget: "remote",
        repo: { path: "/tmp/repo" },
        objective: {
          title: "Investigate repo",
          description: "Investigate files",
          successCriteria: [],
        },
        context: {
          summary: "Investigate files",
          relevantFacts: [],
          relatedLinks: [],
        },
        memoryRefs: {
          shortTerm: [],
          longTerm: [],
        },
        permissions: {
          filesystem: "workspace_write",
          network: "limited",
          git: "branch_write",
          externalComms: "forbidden",
        },
        tools: {
          allow: ["codex"],
        },
        outputs: {
          requirePatch: true,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "ambient-1",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      };
      const executorQueue = {
        enqueue: vi.fn(),
        listPackets: vi.fn().mockReturnValue([]),
        saveResult: vi.fn(),
        listResults: vi.fn().mockReturnValue([]),
      };

      const app = createApp({
        ...deps,
        executorQueue,
        agentRunnerType: "claude-code",
      });
      const postRes = await app.request("/api/v1/executor/packets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(packet),
      });

      expect(postRes.status).toBe(400);
    });

    it("should accept and list executor results", async () => {
      const result: ExecutorResult = {
        packetId: "packet-1",
        boundary: "work",
        executionTarget: "remote",
        status: "succeeded",
        summary: "Done",
        verificationResults: [],
        followUps: [],
        approvalRequired: false,
        startedAt: "2026-01-01T00:00:00.000Z",
        finishedAt: "2026-01-01T00:01:00.000Z",
      };
      const executorQueue = {
        enqueue: vi.fn(),
        listPackets: vi.fn().mockReturnValue([]),
        saveResult: vi.fn(),
        listResults: vi.fn().mockReturnValue([result]),
      };

      const app = createApp({ ...deps, executorQueue });
      const postRes = await app.request("/api/v1/executor/results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result),
      });
      expect(postRes.status).toBe(202);
      expect(executorQueue.saveResult).toHaveBeenCalledWith(result);

      const listRes = await app.request(
        "/api/v1/executor/results?boundary=work",
      );
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.results).toHaveLength(1);
    });
  });
});
