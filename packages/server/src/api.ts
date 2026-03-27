import { Hono } from "hono";
import type { Orchestrator } from "./orchestrator.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";

export interface ApiDeps {
  orchestrator: Orchestrator;
  taskManager: TaskMarkdownManager;
  tasksDir: string;
}

/**
 * Create a Hono application with REST API endpoints.
 */
export function createApp(deps: ApiDeps): Hono {
  const app = new Hono();

  // GET /api/v1/state - Get runtime snapshot
  app.get("/api/v1/state", (c) => {
    try {
      const snapshot = deps.orchestrator.getSnapshot();
      return c.json(snapshot);
    } catch (_err) {
      return c.json({ error: "Failed to get state", status: 500 }, 500);
    }
  });

  // GET /api/v1/tasks - List all tasks
  app.get("/api/v1/tasks", async (c) => {
    try {
      const tasks = await deps.taskManager.listTasks(deps.tasksDir);
      return c.json({ tasks });
    } catch (_err) {
      return c.json({ error: "Failed to list tasks", status: 500 }, 500);
    }
  });

  // POST /api/v1/tasks/:id/approve - Approve a task
  app.post("/api/v1/tasks/:id/approve", async (c) => {
    try {
      const { id } = c.req.param();
      await deps.orchestrator.handleTriageDecision(id, "approve");
      return c.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  // POST /api/v1/tasks/:id/reject - Reject a task
  app.post("/api/v1/tasks/:id/reject", async (c) => {
    try {
      const { id } = c.req.param();
      await deps.orchestrator.handleTriageDecision(id, "reject");
      return c.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  // POST /api/v1/tasks/:id/hold - Hold a task
  app.post("/api/v1/tasks/:id/hold", async (c) => {
    try {
      const { id } = c.req.param();
      await deps.orchestrator.handleTriageDecision(id, "hold");
      return c.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  // POST /api/v1/refresh - Trigger immediate refresh
  app.post("/api/v1/refresh", async (c) => {
    try {
      await deps.orchestrator.refresh();
      return c.json({ ok: true });
    } catch (_err) {
      return c.json({ error: "Failed to refresh", status: 500 }, 500);
    }
  });

  return app;
}
