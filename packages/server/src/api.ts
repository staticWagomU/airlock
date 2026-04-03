import {
  boundarySchema,
  executorResultSchema,
  type MemoryStore,
  reassignRequestSchema,
  taskPacketSchema,
} from "@symphony/shared";
import type { Context } from "hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AmbientStore } from "./ambient-store.js";
import type { ExecutorQueue } from "./executor-queue.js";
import type { LeaseManager } from "./lease-manager.js";
import type { Orchestrator } from "./orchestrator.js";
import type { SubAgentManager } from "./sub-agent-manager.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import type { WorkerRegistry } from "./worker-registry.js";

export interface ApiDeps {
  orchestrator: Orchestrator;
  taskManager: TaskMarkdownManager;
  tasksDir: string;
  subAgentManager?: SubAgentManager;
  memoryStore?: MemoryStore;
  ambientStore?: AmbientStore;
  executorQueue?: ExecutorQueue;
  workerRegistry?: WorkerRegistry;
  leaseManager?: LeaseManager;
}

/**
 * Map a triage decision error to the appropriate HTTP response.
 */
function handleTriageError(c: Context, err: unknown) {
  const message = err instanceof Error ? err.message : "Unknown error";
  if (message.includes("No pending decision")) {
    return c.json({ error: message, status: 404 }, 404);
  }
  return c.json({ error: message, status: 400 }, 400);
}

/**
 * Create a Hono application with REST API endpoints.
 */
export function createApp(deps: ApiDeps): Hono {
  const app = new Hono();

  const getBoundaryQuery = (c: Context) => {
    const boundary = c.req.query("boundary");
    if (!boundary) return { ok: true as const, value: undefined };
    const parsed = boundarySchema.safeParse(boundary);
    if (!parsed.success) {
      return {
        ok: false as const,
        response: c.json({ error: "Invalid boundary", status: 400 }, 400),
      };
    }
    return { ok: true as const, value: parsed.data };
  };

  // CORS middleware for web-app access
  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    }),
  );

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
      const body = await c.req.text();
      if (body && body.trim().length > 0) {
        try {
          JSON.parse(body);
        } catch {
          return c.json({ error: "Invalid JSON body", status: 400 }, 400);
        }
      }

      const { id } = c.req.param();
      await deps.orchestrator.handleTriageDecision(id, "approve");
      return c.json({ ok: true });
    } catch (err) {
      return handleTriageError(c, err);
    }
  });

  // POST /api/v1/tasks/:id/reject - Reject a task
  app.post("/api/v1/tasks/:id/reject", async (c) => {
    try {
      const { id } = c.req.param();
      await deps.orchestrator.handleTriageDecision(id, "reject");
      return c.json({ ok: true });
    } catch (err) {
      return handleTriageError(c, err);
    }
  });

  // POST /api/v1/tasks/:id/hold - Hold a task
  app.post("/api/v1/tasks/:id/hold", async (c) => {
    try {
      const { id } = c.req.param();
      await deps.orchestrator.handleTriageDecision(id, "hold");
      return c.json({ ok: true });
    } catch (err) {
      return handleTriageError(c, err);
    }
  });

  // POST /api/v1/tasks/:id/reassign - Reassign a task's mode
  app.post("/api/v1/tasks/:id/reassign", async (c) => {
    try {
      const body = await c.req.json();
      const parsed = reassignRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid request: mode must be 'ai' or 'human'" },
          400,
        );
      }

      const { id } = c.req.param();
      await deps.orchestrator.reassignTask(id, parsed.data.mode);
      return c.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      if (message.includes("Task not found")) {
        return c.json({ error: message }, 404);
      }
      return c.json({ error: message }, 400);
    }
  });

  // POST /api/v1/refresh - Trigger immediate refresh
  app.post("/api/v1/refresh", async (c) => {
    try {
      // Fire-and-forget: start refresh but don't wait for completion
      deps.orchestrator.refresh().catch(() => {});
      return c.json({ ok: true }, 202);
    } catch (_err) {
      return c.json({ error: "Failed to refresh", status: 500 }, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // SubAgent endpoints
  // ---------------------------------------------------------------------------

  // GET /api/v1/sub-agents - List all sub-agents
  app.get("/api/v1/sub-agents", (c) => {
    if (!deps.subAgentManager) {
      return c.json(
        { error: "SubAgentManager not configured", status: 404 },
        404,
      );
    }
    try {
      const subAgents = deps.subAgentManager.list();
      return c.json({ subAgents });
    } catch (_err) {
      return c.json({ error: "Failed to list sub-agents", status: 500 }, 500);
    }
  });

  // GET /api/v1/sub-agents/:id - Get sub-agent result
  app.get("/api/v1/sub-agents/:id", (c) => {
    if (!deps.subAgentManager) {
      return c.json(
        { error: "SubAgentManager not configured", status: 404 },
        404,
      );
    }
    try {
      const { id } = c.req.param();
      const result = deps.subAgentManager.getResult(id);
      if (!result) {
        return c.json({ error: "Sub-agent not found", status: 404 }, 404);
      }
      return c.json(result);
    } catch (_err) {
      return c.json({ error: "Failed to get sub-agent", status: 500 }, 500);
    }
  });

  // ---------------------------------------------------------------------------
  // Ambient endpoints
  // ---------------------------------------------------------------------------

  app.get("/api/v1/ambient/tasks", (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    try {
      const tasks = deps.ambientStore.listTasks(boundaryResult.value);
      return c.json({ tasks });
    } catch (_err) {
      return c.json({ error: "Failed to list ambient tasks", status: 500 }, 500);
    }
  });

  app.get("/api/v1/ambient/memory/short-term", (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    try {
      const entries = deps.ambientStore.listShortTermMemory(boundaryResult.value);
      return c.json({ entries });
    } catch (_err) {
      return c.json(
        { error: "Failed to list short-term memory entries", status: 500 },
        500,
      );
    }
  });

  app.get("/api/v1/ambient/memory/long-term", (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    try {
      const entries = deps.ambientStore.listLongTermMemory(boundaryResult.value);
      return c.json({ entries });
    } catch (_err) {
      return c.json(
        { error: "Failed to list long-term memory entries", status: 500 },
        500,
      );
    }
  });

  // ---------------------------------------------------------------------------
  // Executor queue endpoints
  // ---------------------------------------------------------------------------

  app.get("/api/v1/executor/packets", (c) => {
    if (!deps.executorQueue) {
      return c.json(
        { error: "ExecutorQueue not configured", status: 404 },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    try {
      const packets = deps.executorQueue.listPackets(boundaryResult.value);
      return c.json({ packets });
    } catch (_err) {
      return c.json({ error: "Failed to list task packets", status: 500 }, 500);
    }
  });

  app.post("/api/v1/executor/packets", async (c) => {
    if (!deps.executorQueue) {
      return c.json(
        { error: "ExecutorQueue not configured", status: 404 },
        404,
      );
    }

    try {
      const body = await c.req.json();
      const parsed = taskPacketSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: "Invalid task packet", status: 400 }, 400);
      }

      deps.executorQueue.enqueue(parsed.data);
      return c.json({ ok: true, packetId: parsed.data.packetId }, 202);
    } catch (_err) {
      return c.json({ error: "Failed to enqueue task packet", status: 500 }, 500);
    }
  });

  app.get("/api/v1/executor/results", (c) => {
    if (!deps.executorQueue) {
      return c.json(
        { error: "ExecutorQueue not configured", status: 404 },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    try {
      const results = deps.executorQueue.listResults(boundaryResult.value);
      return c.json({ results });
    } catch (_err) {
      return c.json(
        { error: "Failed to list executor results", status: 500 },
        500,
      );
    }
  });

  app.post("/api/v1/executor/results", async (c) => {
    if (!deps.executorQueue) {
      return c.json(
        { error: "ExecutorQueue not configured", status: 404 },
        404,
      );
    }

    try {
      const body = await c.req.json();
      const parsed = executorResultSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: "Invalid executor result", status: 400 }, 400);
      }

      deps.executorQueue.saveResult(parsed.data);
      return c.json({ ok: true, packetId: parsed.data.packetId }, 202);
    } catch (_err) {
      return c.json(
        { error: "Failed to save executor result", status: 500 },
        500,
      );
    }
  });

  // ---------------------------------------------------------------------------
  // Memory endpoints
  // ---------------------------------------------------------------------------

  // GET /api/v1/memory - List all memory entries
  app.get("/api/v1/memory", (c) => {
    if (!deps.memoryStore) {
      return c.json({ error: "MemoryStore not configured", status: 404 }, 404);
    }
    try {
      const entries = deps.memoryStore.list();
      return c.json({ entries });
    } catch (_err) {
      return c.json(
        { error: "Failed to list memory entries", status: 500 },
        500,
      );
    }
  });

  // GET /api/v1/memory/:key - Get memory entry by key
  app.get("/api/v1/memory/:key", (c) => {
    if (!deps.memoryStore) {
      return c.json({ error: "MemoryStore not configured", status: 404 }, 404);
    }
    try {
      const { key } = c.req.param();
      const entry = deps.memoryStore.get(key);
      if (!entry) {
        return c.json({ error: "Memory entry not found", status: 404 }, 404);
      }
      return c.json(entry);
    } catch (_err) {
      return c.json({ error: "Failed to get memory entry", status: 500 }, 500);
    }
  });

  // DELETE /api/v1/memory/:key - Delete memory entry by key
  app.delete("/api/v1/memory/:key", (c) => {
    if (!deps.memoryStore) {
      return c.json({ error: "MemoryStore not configured", status: 404 }, 404);
    }
    try {
      const { key } = c.req.param();
      const deleted = deps.memoryStore.delete(key);
      if (!deleted) {
        return c.json({ error: "Memory entry not found", status: 404 }, 404);
      }
      return c.json({ ok: true });
    } catch (_err) {
      return c.json(
        { error: "Failed to delete memory entry", status: 500 },
        500,
      );
    }
  });

  // ---------------------------------------------------------------------------
  // Worker endpoints
  // ---------------------------------------------------------------------------

  // GET /api/v1/workers — List connected workers
  app.get("/api/v1/workers", (c) => {
    if (!deps.workerRegistry) {
      return c.json([]);
    }
    return c.json(deps.workerRegistry.getActiveWorkers());
  });

  // GET /api/v1/workers/:id — Get specific worker
  app.get("/api/v1/workers/:id", (c) => {
    if (!deps.workerRegistry) {
      return c.json({ error: "Worker registry not available" }, 404);
    }
    const worker = deps.workerRegistry.getWorker(c.req.param("id"));
    if (!worker) {
      return c.json({ error: "Worker not found" }, 404);
    }
    return c.json(worker);
  });

  // POST /api/v1/workers/:id/drain — Set worker to draining state
  app.post("/api/v1/workers/:id/drain", (c) => {
    if (!deps.workerRegistry) {
      return c.json({ error: "Worker registry not available" }, 404);
    }
    const worker = deps.workerRegistry.getWorker(c.req.param("id"));
    if (!worker) {
      return c.json({ error: "Worker not found" }, 404);
    }
    worker.status = "draining";
    return c.json({ ok: true });
  });

  // GET /api/v1/leases — List active leases
  app.get("/api/v1/leases", (c) => {
    if (!deps.leaseManager) {
      return c.json([]);
    }
    const workers = deps.workerRegistry?.getActiveWorkers() ?? [];
    const allLeases = [];
    for (const worker of workers) {
      allLeases.push(...deps.leaseManager.getByWorker(worker.workerId));
    }
    return c.json(allLeases);
  });

  return app;
}
