import type {
  MemoryEntry,
  MemoryStore,
  RuntimeSnapshot,
  SubAgentTask,
  TaskMarkdown,
} from "@symphony/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ApiDeps, createApp } from "../api.js";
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
    } as unknown as TaskMarkdownManager,
    tasksDir: "/tmp/tasks",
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
        (deps.orchestrator as unknown as Record<string, ReturnType<typeof vi.fn>>)
          .reassignTask,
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
});
