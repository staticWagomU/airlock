import type { RuntimeSnapshot, TaskMarkdown } from "@symphony/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ApiDeps, createApp } from "../api.js";
import type { Orchestrator } from "../orchestrator.js";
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

    it("should return 400 on invalid task", async () => {
      (
        deps.orchestrator.handleTriageDecision as ReturnType<typeof vi.fn>
      ).mockRejectedValue(new Error("No pending decision"));
      const app = createApp(deps);
      const res = await app.request("/api/v1/tasks/invalid/approve", {
        method: "POST",
      });

      expect(res.status).toBe(400);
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

  describe("POST /api/v1/refresh", () => {
    it("should trigger a refresh", async () => {
      const app = createApp(deps);
      const res = await app.request("/api/v1/refresh", {
        method: "POST",
      });

      expect(res.status).toBe(200);
      expect(deps.orchestrator.refresh).toHaveBeenCalled();
    });

    it("should return 500 on error", async () => {
      (deps.orchestrator.refresh as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("Refresh failed"),
      );
      const app = createApp(deps);
      const res = await app.request("/api/v1/refresh", {
        method: "POST",
      });

      expect(res.status).toBe(500);
    });
  });
});
