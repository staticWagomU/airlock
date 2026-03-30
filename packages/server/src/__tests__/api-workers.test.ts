import type { WorkerInfo } from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import { type ApiDeps, createApp } from "../api.js";

// --- Mock helpers ---

function createMockOrchestrator() {
  return {
    getSnapshot: vi.fn().mockReturnValue({
      pollIntervalMs: 100,
      maxConcurrentAgents: 2,
      running: {},
      claimed: [],
      retryAttempts: {},
      pendingTriage: [],
      awaitingDecision: [],
      tokenTotals: { input: 0, output: 0, total: 0 },
      completed: [],
      codexTotals: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        secondsRunning: 0,
      },
      codexRateLimits: null,
      timestamp: new Date().toISOString(),
    }),
    handleTriageDecision: vi.fn(),
    reassignTask: vi.fn(),
    refresh: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
  };
}

function createMockTaskManager() {
  return {
    listTasks: vi.fn().mockResolvedValue([]),
    readTask: vi.fn(),
    writeTask: vi.fn(),
    updateTaskState: vi.fn(),
    createTaskFromInboxEntry: vi.fn(),
    reassignTask: vi.fn(),
  };
}

function makeWorkerInfo(overrides: Partial<WorkerInfo> = {}): WorkerInfo {
  return {
    workerId: "worker-1",
    hostname: "macbook",
    capabilities: [],
    maxConcurrent: 2,
    registeredAt: new Date().toISOString(),
    lastHeartbeatAt: new Date().toISOString(),
    status: "active",
    ...overrides,
  };
}

function buildDeps(overrides: Partial<ApiDeps> = {}): ApiDeps {
  return {
    orchestrator:
      createMockOrchestrator() as unknown as ApiDeps["orchestrator"],
    taskManager: createMockTaskManager() as unknown as ApiDeps["taskManager"],
    tasksDir: "/tmp/tasks",
    ...overrides,
  };
}

// --- Tests ---

describe("Worker API endpoints", () => {
  describe("GET /api/v1/workers", () => {
    it("returns empty array when no registry", async () => {
      const deps = buildDeps(); // no workerRegistry
      const app = createApp(deps);

      const res = await app.request("/api/v1/workers");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data).toEqual([]);
    });

    it("returns active workers", async () => {
      const worker1 = makeWorkerInfo({ workerId: "w-1", hostname: "host-a" });
      const worker2 = makeWorkerInfo({ workerId: "w-2", hostname: "host-b" });
      const workerRegistry = {
        getActiveWorkers: vi.fn().mockReturnValue([worker1, worker2]),
        getWorker: vi.fn(),
        getWorkersForHost: vi.fn(),
        detectDisconnected: vi.fn(),
        register: vi.fn(),
        deregister: vi.fn(),
        heartbeat: vi.fn(),
      };

      const deps = buildDeps({
        workerRegistry: workerRegistry as unknown as ApiDeps["workerRegistry"],
      });
      const app = createApp(deps);

      const res = await app.request("/api/v1/workers");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data).toHaveLength(2);
      expect(data[0].workerId).toBe("w-1");
      expect(data[1].workerId).toBe("w-2");
    });
  });

  describe("GET /api/v1/workers/:id", () => {
    it("returns 404 for unknown worker", async () => {
      const workerRegistry = {
        getActiveWorkers: vi.fn().mockReturnValue([]),
        getWorker: vi.fn().mockReturnValue(null),
        getWorkersForHost: vi.fn(),
        detectDisconnected: vi.fn(),
        register: vi.fn(),
        deregister: vi.fn(),
        heartbeat: vi.fn(),
      };

      const deps = buildDeps({
        workerRegistry: workerRegistry as unknown as ApiDeps["workerRegistry"],
      });
      const app = createApp(deps);

      const res = await app.request("/api/v1/workers/nonexistent");
      expect(res.status).toBe(404);

      const data = await res.json();
      expect(data.error).toBe("Worker not found");
    });
  });

  describe("GET /api/v1/leases", () => {
    it("returns empty array when no leaseManager", async () => {
      const deps = buildDeps(); // no leaseManager
      const app = createApp(deps);

      const res = await app.request("/api/v1/leases");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data).toEqual([]);
    });
  });

  describe("POST /api/v1/workers/:id/drain", () => {
    it("sets worker to draining", async () => {
      const worker = makeWorkerInfo({ workerId: "w-drain", status: "active" });
      const workerRegistry = {
        getActiveWorkers: vi.fn().mockReturnValue([worker]),
        getWorker: vi.fn().mockReturnValue(worker),
        getWorkersForHost: vi.fn(),
        detectDisconnected: vi.fn(),
        register: vi.fn(),
        deregister: vi.fn(),
        heartbeat: vi.fn(),
      };

      const deps = buildDeps({
        workerRegistry: workerRegistry as unknown as ApiDeps["workerRegistry"],
      });
      const app = createApp(deps);

      const res = await app.request("/api/v1/workers/w-drain/drain", {
        method: "POST",
      });
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data).toEqual({ ok: true });

      // Verify the worker's status was mutated to "draining"
      expect(worker.status).toBe("draining");
    });
  });
});
