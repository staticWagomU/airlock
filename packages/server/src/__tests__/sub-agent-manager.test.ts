import { beforeEach, describe, expect, it, vi } from "vitest";
import { SubAgentManager } from "../sub-agent-manager.js";

describe("SubAgentManager", () => {
  let manager: SubAgentManager;
  let executor: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    executor = vi.fn().mockResolvedValue("done");
    manager = new SubAgentManager(executor);
  });

  describe("spawn", () => {
    it("should create a sub-agent and return its ID", async () => {
      const id = await manager.spawn("task-001", "Fix the bug");

      expect(id).toBe("sa-1");
      const task = manager.getResult(id);
      expect(task).toBeDefined();
      expect(task?.parentTaskId).toBe("task-001");
      expect(task?.prompt).toBe("Fix the bug");
    });

    it("should start async execution", async () => {
      let resolve: (value: string) => void = () => {};
      const promise = new Promise<string>((r) => {
        resolve = r;
      });
      executor.mockReturnValue(promise);

      const id = await manager.spawn("task-001", "Do work");

      // executor should have been called
      expect(executor).toHaveBeenCalledWith("Do work");

      // Task should be running while executor hasn't resolved
      const task = manager.getResult(id);
      expect(task?.status).toBe("running");

      resolve("result");
      // Wait for microtask to settle
      await vi.waitFor(() => {
        expect(manager.getResult(id)?.status).toBe("completed");
      });
    });

    it("should throw when maxConcurrent is exceeded", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      await manager.spawn("task-001", "p1");
      await manager.spawn("task-001", "p2");
      await manager.spawn("task-001", "p3");

      await expect(manager.spawn("task-001", "p4")).rejects.toThrow();
    });
  });

  describe("getResult", () => {
    it("should return running task", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      const id = await manager.spawn("task-001", "Work");
      const task = manager.getResult(id);

      expect(task).toBeDefined();
      expect(task?.status).toBe("running");
      expect(task?.id).toBe("sa-1");
      expect(task?.parentTaskId).toBe("task-001");
      expect(task?.prompt).toBe("Work");
      expect(task?.startedAt).toBeDefined();
    });

    it("should return completed task after executor resolves", async () => {
      executor.mockResolvedValue("success result");

      const id = await manager.spawn("task-001", "Work");

      await vi.waitFor(() => {
        expect(manager.getResult(id)?.status).toBe("completed");
      });

      const task = manager.getResult(id);
      expect(task).toBeDefined();
      expect(task?.result).toBe("success result");
      expect(task?.completedAt).toBeDefined();
    });

    it("should return failed task with error message when executor throws", async () => {
      executor.mockRejectedValue(new Error("Something went wrong"));

      const id = await manager.spawn("task-001", "Work");

      await vi.waitFor(() => {
        expect(manager.getResult(id)?.status).toBe("failed");
      });

      const task = manager.getResult(id);
      expect(task).toBeDefined();
      expect(task?.error).toBe("Something went wrong");
      expect(task?.completedAt).toBeDefined();
    });

    it("should return undefined for unknown task ID", () => {
      const task = manager.getResult("sa-999");
      expect(task).toBeUndefined();
    });
  });

  describe("list", () => {
    it("should return all tasks", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      await manager.spawn("task-001", "p1");
      await manager.spawn("task-002", "p2");
      await manager.spawn("task-003", "p3");

      const all = manager.list();
      expect(all).toHaveLength(3);
    });

    it("should filter by parentTaskId", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      await manager.spawn("task-001", "p1");
      await manager.spawn("task-002", "p2");
      await manager.spawn("task-001", "p3");

      const filtered = manager.list("task-001");
      expect(filtered).toHaveLength(2);
      for (const t of filtered) {
        expect(t.parentTaskId).toBe("task-001");
      }
    });
  });

  describe("runningCount", () => {
    it("should return the number of running tasks", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      expect(manager.runningCount()).toBe(0);

      await manager.spawn("task-001", "p1");
      expect(manager.runningCount()).toBe(1);

      await manager.spawn("task-001", "p2");
      expect(manager.runningCount()).toBe(2);
    });

    it("should decrease when a task completes", async () => {
      executor.mockResolvedValue("ok");

      await manager.spawn("task-001", "p1");

      await vi.waitFor(() => {
        expect(manager.runningCount()).toBe(0);
      });
    });
  });

  describe("cleanup", () => {
    it("should remove tasks for the given parentTaskId", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      await manager.spawn("task-001", "p1");
      await manager.spawn("task-002", "p2");
      await manager.spawn("task-001", "p3");

      manager.cleanup("task-001");

      expect(manager.list()).toHaveLength(1);
      expect(manager.list()[0].parentTaskId).toBe("task-002");
      expect(manager.runningCount()).toBe(1);
    });
  });

  describe("dispose", () => {
    it("should clear all tasks", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      await manager.spawn("task-001", "p1");
      await manager.spawn("task-002", "p2");

      manager.dispose();

      expect(manager.list()).toHaveLength(0);
      expect(manager.runningCount()).toBe(0);
    });
  });

  describe("ID generation", () => {
    it("should generate sequential IDs: sa-1, sa-2, ...", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      const id1 = await manager.spawn("task-001", "p1");
      const id2 = await manager.spawn("task-001", "p2");
      const id3 = await manager.spawn("task-001", "p3");

      expect(id1).toBe("sa-1");
      expect(id2).toBe("sa-2");
      expect(id3).toBe("sa-3");
    });
  });

  describe("edge cases", () => {
    it("should handle executor that resolves immediately (synchronous completion)", async () => {
      executor.mockResolvedValue("instant-result");

      const id = await manager.spawn("task-001", "Quick work");

      // Wait for microtask to settle
      await vi.waitFor(() => {
        expect(manager.getResult(id)?.status).toBe("completed");
      });

      const task = manager.getResult(id);
      expect(task).toBeDefined();
      expect(task?.result).toBe("instant-result");
    });

    it("should allow multiple sub-agents for the same parentTaskId", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      const id1 = await manager.spawn("task-001", "p1");
      const id2 = await manager.spawn("task-001", "p2");

      expect(id1).not.toBe(id2);

      const tasks = manager.list("task-001");
      expect(tasks).toHaveLength(2);
      expect(tasks[0].parentTaskId).toBe("task-001");
      expect(tasks[1].parentTaskId).toBe("task-001");
    });

    it("should allow spawning after cleanup() with continued ID sequence", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      const id1 = await manager.spawn("task-001", "p1");
      expect(id1).toBe("sa-1");

      manager.cleanup("task-001");
      expect(manager.list()).toHaveLength(0);

      const id2 = await manager.spawn("task-001", "p2");
      // ID should continue from where it left off
      expect(id2).toBe("sa-2");
    });

    it("should throw when spawn() is called after dispose()", async () => {
      manager.dispose();

      await expect(manager.spawn("task-001", "p1")).rejects.toThrow(
        /disposed/i,
      );
    });
  });

  describe("config", () => {
    it("should use default config values", async () => {
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      // Default maxConcurrent is 3
      await manager.spawn("task-001", "p1");
      await manager.spawn("task-001", "p2");
      await manager.spawn("task-001", "p3");

      await expect(manager.spawn("task-001", "p4")).rejects.toThrow();
    });

    it("should respect custom maxConcurrent", async () => {
      const customManager = new SubAgentManager(executor, { maxConcurrent: 1 });
      const neverResolve = new Promise<string>(() => {});
      executor.mockReturnValue(neverResolve);

      await customManager.spawn("task-001", "p1");

      await expect(customManager.spawn("task-001", "p2")).rejects.toThrow();
    });
  });
});
