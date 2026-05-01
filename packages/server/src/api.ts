import type { RunStore } from "@airlock/shared";
import {
  ambientCreateShortTermMemoryRequestSchema,
  ambientDispatchRequestSchema,
  ambientIngestRequestSchema,
  ambientPromoteMemoryRequestSchema,
  ambientTaskReviewRequestSchema,
  applyRunTransition,
  boundarySchema,
  connectorConfigurationSchema,
  executorKindSchema,
  executorResultSchema,
  type MemoryStore,
  type PromotionCandidate,
  reassignRequestSchema,
  taskPacketSchema,
  validateTaskPacketPolicy,
} from "@airlock/shared";
import type { Context } from "hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { ingestConnectorRecords } from "./ambient-connector-ingest-service.js";
import { AmbientCrewRegistry } from "./ambient-crew.js";
import { dispatchAmbientTask } from "./ambient-dispatch-service.js";
import { buildAmbientLinks } from "./ambient-links.js";
import {
  createShortTermMemoryEntry,
  promoteShortTermMemory,
  saveTaskWithInitialMemory,
} from "./ambient-memory-service.js";
import {
  approveAmbientTask,
  holdAmbientTask,
  rejectAmbientTask,
} from "./ambient-review-service.js";
import { ingestAmbientTasksFromText } from "./ambient-router.js";
import type { AmbientStore } from "./ambient-store.js";
import {
  CapabilityAwareConnectorSource,
  type ConnectorOperation,
  ConnectorOperationError,
  type ConnectorRegistry,
  READ_ONLY_CONNECTOR_KINDS,
  type ReadOnlyConnectorKind,
  type ReadOnlyConnectorSource,
} from "./connectors/index.js";
import type { ExecutorQueue } from "./executor-queue.js";
import type { ExecutorRegistry } from "./executor-registry.js";
import type { LeaseManager } from "./lease-manager.js";
import type { Orchestrator } from "./orchestrator.js";
import type { ConnectorConfigStore } from "./sqlite-connector-config-store.js";
import type { SubAgentManager } from "./sub-agent-manager.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import type { RuntimeAgentRunner } from "./task-packet-runtime-policy.js";
import { validateTaskPacketAgainstRuntime } from "./task-packet-runtime-policy.js";
import type { WorkerRegistry } from "./worker-registry.js";

export interface ApiDeps {
  orchestrator: Orchestrator;
  taskManager: TaskMarkdownManager;
  tasksDir: string;
  subAgentManager?: SubAgentManager;
  memoryStore?: MemoryStore;
  ambientStore?: AmbientStore;
  runStore?: RunStore;
  executorQueue?: ExecutorQueue;
  executorRegistry?: ExecutorRegistry;
  connectorRegistry?: ConnectorRegistry;
  connectorConfigStore?: ConnectorConfigStore;
  readOnlyConnectorSource?: ReadOnlyConnectorSource;
  agentRunnerType?: RuntimeAgentRunner;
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

function markMatchingPromotionCandidate(
  store: AmbientStore,
  entryIds: string[],
  fact: string,
  kind: PromotionCandidate["suggestedKind"],
  status: PromotionCandidate["status"],
): void {
  const entrySet = new Set(entryIds);
  const candidate = store.listPromotionCandidates().find((candidate) => {
    if (candidate.status !== "pending") return false;
    if (candidate.suggestedFact !== fact) return false;
    if (candidate.suggestedKind !== kind) return false;
    if (candidate.entries.length !== entrySet.size) return false;
    return candidate.entries.every((entryId) => entrySet.has(entryId));
  });

  if (!candidate) return;

  store.savePromotionCandidate({
    ...candidate,
    status,
  });
}

/**
 * Create a Hono application with REST API endpoints.
 */
export function createApp(deps: ApiDeps): Hono {
  const app = new Hono();
  const ambientCrews = new AmbientCrewRegistry();
  const connectorIngestRequestSchema = z.object({
    boundary: boundarySchema.optional(),
    accountId: z.string().min(1).optional(),
    workspaceId: z.string().min(1).optional(),
    limit: z.number().int().positive().max(100).optional(),
  });
  const ambientRunStopRequestSchema = z.object({
    reason: z.string().min(1).optional(),
  });
  const ambientRunResumeRequestSchema = z.object({
    prompt: z.string().min(1),
  });
  const ambientRunExecutorRequestSchema = z.object({
    executorKind: executorKindSchema,
  });
  const ambientRunBlockerAckRequestSchema = z.object({
    reason: z.string().min(1).optional(),
  });

  const buildAmbientControlPlaneSnapshot = (
    boundary: "work" | "private" | "ambiguous",
  ) => {
    const ambientTasks = deps.ambientStore?.listTasks(boundary) ?? [];
    const connectorConfigurations =
      deps.connectorConfigStore?.list(boundary) ?? [];
    const shortTermMemoryEntries =
      deps.ambientStore?.listShortTermMemory(boundary) ?? [];
    const longTermMemoryEntries =
      deps.ambientStore?.listLongTermMemory(boundary) ?? [];
    const approvalQueue = ambientTasks.filter(
      (task) =>
        task.boundary !== "ambiguous" &&
        task.state.approvalStatus === "needs_review",
    );
    const ambiguousQueue = ambientTasks.filter(
      (task) => task.boundary === "ambiguous",
    );

    return {
      selectedBoundary: boundary,
      ambientTasks,
      connectorConfigurations,
      shortTermMemoryEntries,
      longTermMemoryEntries,
      approvalQueue,
      ambiguousQueue,
      updatedAt: new Date().toISOString(),
    };
  };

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

  app.get("/api/v1/ambient/control-plane", (c) => {
    if (!deps.ambientStore || !deps.connectorConfigStore) {
      return c.json(
        { error: "Ambient control plane not configured", status: 404 },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    const boundary = boundaryResult.value ?? "work";
    return c.json(buildAmbientControlPlaneSnapshot(boundary));
  });

  app.get("/api/v1/connectors/read-only", (c) => {
    if (!deps.connectorRegistry) {
      return c.json(
        { error: "ConnectorRegistry not configured", status: 404 },
        404,
      );
    }
    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    const connectors = deps.connectorRegistry.list().map((connector) => {
      const matchingConfigs = deps.connectorConfigStore
        ? deps.connectorConfigStore
            .list(boundaryResult.value)
            .filter(
              (configuration) =>
                configuration.connector === connector.kind &&
                configuration.enabled,
            )
        : [];
      return {
        kind: connector.kind,
        accessProfile: connector.accessProfile,
        accountIds: matchingConfigs.map(
          (configuration) => configuration.accountId,
        ),
      };
    });

    return c.json({ connectors });
  });

  app.get("/api/v1/connectors/configurations", (c) => {
    if (!deps.connectorConfigStore) {
      return c.json(
        { error: "ConnectorConfigStore not configured", status: 404 },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    return c.json({
      configurations: deps.connectorConfigStore.list(boundaryResult.value),
    });
  });

  app.put("/api/v1/connectors/configurations", async (c) => {
    if (!deps.connectorConfigStore) {
      return c.json(
        { error: "ConnectorConfigStore not configured", status: 404 },
        404,
      );
    }
    try {
      const body = await c.req.json();
      const parsed = z.array(connectorConfigurationSchema).safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid connector configurations", status: 400 },
          400,
        );
      }
      return c.json({
        configurations: deps.connectorConfigStore.replace(parsed.data),
      });
    } catch (_err) {
      return c.json(
        { error: "Failed to replace connector configurations", status: 500 },
        500,
      );
    }
  });

  app.post("/api/v1/connectors/configurations", async (c) => {
    if (!deps.connectorConfigStore) {
      return c.json(
        { error: "ConnectorConfigStore not configured", status: 404 },
        404,
      );
    }
    try {
      const body = await c.req.json();
      const parsed = connectorConfigurationSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid connector configuration", status: 400 },
          400,
        );
      }
      return c.json({
        configuration: deps.connectorConfigStore.upsert(parsed.data),
      });
    } catch (_err) {
      return c.json(
        { error: "Failed to upsert connector configuration", status: 500 },
        500,
      );
    }
  });

  app.post("/api/v1/connectors/read-only/:kind/ingest", async (c) => {
    if (
      !deps.connectorRegistry ||
      !deps.readOnlyConnectorSource ||
      !deps.ambientStore ||
      !deps.connectorConfigStore
    ) {
      return c.json(
        { error: "Read-only connector ingestion not configured", status: 404 },
        404,
      );
    }

    const kind = c.req.param("kind") as ReadOnlyConnectorKind;
    if (!READ_ONLY_CONNECTOR_KINDS.includes(kind)) {
      return c.json({ error: "Unsupported connector", status: 400 }, 400);
    }

    try {
      const bodyText = await c.req.text();
      const rawBody =
        bodyText.trim().length > 0 ? (JSON.parse(bodyText) as unknown) : {};
      const parsed = connectorIngestRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid connector ingest request", status: 400 },
          400,
        );
      }

      const boundary = parsed.data.boundary;
      const matchingConfigurations = deps.connectorConfigStore
        .list(boundary)
        .filter(
          (configuration) =>
            configuration.connector === kind &&
            configuration.enabled &&
            (parsed.data.accountId
              ? configuration.accountId === parsed.data.accountId
              : true),
        );
      if (matchingConfigurations.length === 0) {
        return c.json(
          {
            error: "No enabled connector configuration for ingest",
            status: 400,
          },
          400,
        );
      }

      const connector = deps.connectorRegistry.get(kind);
      const requiredOperation: ConnectorOperation =
        connector?.accessProfile === "draft-only" ? "draft" : "read";
      const selectedConfiguration = matchingConfigurations.find(
        (configuration) => configuration.modes.includes(requiredOperation),
      );
      if (!selectedConfiguration) {
        return c.json(
          {
            error: `Connector configuration does not allow ${requiredOperation}`,
            status: 400,
          },
          400,
        );
      }

      // Wrap the source with capability enforcement so that even if
      // the API-level checks are bypassed, the source itself refuses
      // operations that the registry does not permit.
      const capabilityAwareSource = new CapabilityAwareConnectorSource(
        deps.readOnlyConnectorSource,
        deps.connectorRegistry,
      );

      const records = await capabilityAwareSource.list(kind, {
        accountId: selectedConfiguration.accountId,
        limit: parsed.data.limit,
      });
      const result = await ingestConnectorRecords({
        store: deps.ambientStore,
        records,
        boundaryHint: selectedConfiguration.boundary,
        workspaceId: parsed.data.workspaceId,
      });

      return c.json({ ok: true, ingested: result.taskIds }, 202);
    } catch (err) {
      if (err instanceof ConnectorOperationError) {
        return c.json({ error: err.message, status: 403 }, 403);
      }
      return c.json(
        { error: "Failed to ingest connector records", status: 500 },
        500,
      );
    }
  });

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
      return c.json(
        { error: "Failed to list ambient tasks", status: 500 },
        500,
      );
    }
  });

  app.get("/api/v1/ambient/runs", async (c) => {
    if (!deps.runStore) {
      return c.json({ error: "RunStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }
    const boundary = boundaryResult.value ?? "work";

    try {
      const taskId = c.req.query("taskId");
      const runs = taskId
        ? await deps.runStore.listByTask(boundary, taskId)
        : await deps.runStore.listActive(boundary);
      return c.json({ runs });
    } catch {
      return c.json({ error: "Failed to list ambient runs", status: 500 }, 500);
    }
  });

  app.get("/api/v1/ambient/runs/:id", async (c) => {
    if (!deps.runStore) {
      return c.json({ error: "RunStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }
    const boundary = boundaryResult.value ?? "work";

    try {
      const run = await deps.runStore.get(boundary, c.req.param("id"));
      if (!run) {
        return c.json({ error: "Ambient run not found", status: 404 }, 404);
      }
      return c.json({ run });
    } catch {
      return c.json({ error: "Failed to get ambient run", status: 500 }, 500);
    }
  });

  app.post("/api/v1/ambient/runs/:id/stop", async (c) => {
    if (!deps.runStore || !deps.executorRegistry) {
      return c.json(
        { error: "Run stop dependencies not configured", status: 404 },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }
    const boundary = boundaryResult.value ?? "work";

    try {
      const bodyText = await c.req.text();
      const body =
        bodyText.trim().length > 0 ? (JSON.parse(bodyText) as unknown) : {};
      const parsed = ambientRunStopRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient run stop request", status: 400 },
          400,
        );
      }

      const run = await deps.runStore.get(boundary, c.req.param("id"));
      if (!run) {
        return c.json({ error: "Ambient run not found", status: 404 }, 404);
      }
      if (!run.executorKind) {
        return c.json(
          { error: "Ambient run has no executor kind", status: 400 },
          400,
        );
      }

      const resolved = deps.executorRegistry.resolve({
        boundary,
        kind: run.executorKind,
      });
      if (!resolved.ok) {
        return c.json({ error: resolved.reason, status: 400 }, 400);
      }

      const reason = parsed.data.reason ?? "Stopped from mobile API";
      await resolved.executor.stop(run.runId, reason);
      const stopped = applyRunTransition(
        { ...run, lastFailureReason: reason },
        "cancelled",
      );
      await deps.runStore.update(boundary, stopped);
      return c.json({ ok: true, run: stopped });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  app.post("/api/v1/ambient/runs/:id/resume", async (c) => {
    if (!deps.runStore || !deps.executorRegistry) {
      return c.json(
        { error: "Run resume dependencies not configured", status: 404 },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }
    const boundary = boundaryResult.value ?? "work";

    try {
      const body = await c.req.json();
      const parsed = ambientRunResumeRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient run resume request", status: 400 },
          400,
        );
      }

      const run = await deps.runStore.get(boundary, c.req.param("id"));
      if (!run) {
        return c.json({ error: "Ambient run not found", status: 404 }, 404);
      }
      if (!run.executorKind) {
        return c.json(
          { error: "Ambient run has no executor kind", status: 400 },
          400,
        );
      }

      const resolved = deps.executorRegistry.resolve({
        boundary,
        kind: run.executorKind,
      });
      if (!resolved.ok) {
        return c.json({ error: resolved.reason, status: 400 }, 400);
      }

      await resolved.executor.resume(run.runId, parsed.data.prompt);
      const resumed = applyRunTransition(run, "recovering");
      await deps.runStore.update(boundary, resumed);
      return c.json({ ok: true, run: resumed });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  app.post("/api/v1/ambient/runs/:id/executor", async (c) => {
    if (!deps.runStore || !deps.executorRegistry) {
      return c.json(
        {
          error: "Run executor change dependencies not configured",
          status: 404,
        },
        404,
      );
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }
    const boundary = boundaryResult.value ?? "work";

    try {
      const body = await c.req.json();
      const parsed = ambientRunExecutorRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient run executor request", status: 400 },
          400,
        );
      }

      const run = await deps.runStore.get(boundary, c.req.param("id"));
      if (!run) {
        return c.json({ error: "Ambient run not found", status: 404 }, 404);
      }
      if (run.state === "running" || run.state === "preparing") {
        return c.json(
          {
            error:
              "Executor can only be changed before dispatch or after the run stops",
            status: 400,
          },
          400,
        );
      }

      const resolved = deps.executorRegistry.resolve({
        boundary,
        kind: parsed.data.executorKind,
      });
      if (!resolved.ok) {
        return c.json({ error: resolved.reason, status: 400 }, 400);
      }

      const updated = {
        ...run,
        executorKind: parsed.data.executorKind,
        updatedAt: new Date().toISOString(),
      };
      await deps.runStore.update(boundary, updated);
      return c.json({ ok: true, run: updated });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  app.post("/api/v1/ambient/runs/:id/blockers/ack", async (c) => {
    if (!deps.runStore) {
      return c.json({ error: "RunStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }
    const boundary = boundaryResult.value ?? "work";

    try {
      const bodyText = await c.req.text();
      const body =
        bodyText.trim().length > 0 ? (JSON.parse(bodyText) as unknown) : {};
      const parsed = ambientRunBlockerAckRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient run blocker acknowledgement", status: 400 },
          400,
        );
      }

      const run = await deps.runStore.get(boundary, c.req.param("id"));
      if (!run) {
        return c.json({ error: "Ambient run not found", status: 404 }, 404);
      }
      if (run.state !== "blocked") {
        return c.json(
          { error: "Only blocked runs can acknowledge blockers", status: 400 },
          400,
        );
      }

      const reason = parsed.data.reason ?? "Blocker acknowledged by human";
      const acknowledged = applyRunTransition(
        { ...run, lastFailureReason: reason },
        "cancelled",
      );
      await deps.runStore.update(boundary, acknowledged);
      return c.json({ ok: true, run: acknowledged });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  app.get("/api/v1/ambient/tasks/:id/links", async (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const task = deps.ambientStore.getTask(c.req.param("id"));
    if (!task) {
      return c.json({ error: "Ambient task not found", status: 404 }, 404);
    }

    const runs = deps.runStore
      ? await deps.runStore.listByTask(task.boundary, task.id)
      : [];
    return c.json({ links: buildAmbientLinks({ runs, task }) });
  });

  app.post("/api/v1/ambient/tasks/ingest", async (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    try {
      const body = await c.req.json();
      const parsed = ambientIngestRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient ingest request", status: 400 },
          400,
        );
      }

      const ingested = ingestAmbientTasksFromText(parsed.data.input, {
        boundaryHint: parsed.data.boundary,
        taskKind: parsed.data.kind,
        connector: parsed.data.connector,
        accountId: parsed.data.accountId,
        workspaceId: parsed.data.workspaceId,
        sourceIdPrefix: "api-ingest",
      });

      const ambientStore = deps.ambientStore;
      const savedTasks = ingested.map(
        (result) =>
          saveTaskWithInitialMemory(
            ambientStore,
            ambientCrews
              .forBoundary(result.task.boundary)
              .prepareTask(result.task),
          ).task,
      );

      return c.json({
        ok: true,
        tasks: savedTasks,
      });
    } catch (_err) {
      return c.json(
        { error: "Failed to ingest ambient tasks", status: 500 },
        500,
      );
    }
  });

  app.post("/api/v1/ambient/tasks/:id/approve", async (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    try {
      const bodyText = await c.req.text();
      const body =
        bodyText.trim().length > 0 ? (JSON.parse(bodyText) as unknown) : {};
      const parsed = ambientTaskReviewRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient review request", status: 400 },
          400,
        );
      }

      const task = approveAmbientTask({
        store: deps.ambientStore,
        taskId: c.req.param("id"),
        boundary: parsed.data.boundary,
        crews: ambientCrews,
      });
      if (!task) {
        return c.json({ error: "Ambient task not found", status: 404 }, 404);
      }
      try {
        deps.orchestrator.recordAudit({
          taskId: task.id,
          action: "approve",
          boundary: task.boundary,
        });
      } catch {
        /* audit is best-effort */
      }
      return c.json({ ok: true, task });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  app.post("/api/v1/ambient/tasks/:id/reject", (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const task = rejectAmbientTask({
      store: deps.ambientStore,
      taskId: c.req.param("id"),
    });
    if (!task) {
      return c.json({ error: "Ambient task not found", status: 404 }, 404);
    }
    try {
      deps.orchestrator.recordAudit({
        taskId: task.id,
        action: "reject",
        boundary: task.boundary,
      });
    } catch {
      /* audit is best-effort */
    }
    return c.json({ ok: true, task });
  });

  app.post("/api/v1/ambient/tasks/:id/hold", (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const task = holdAmbientTask({
      store: deps.ambientStore,
      taskId: c.req.param("id"),
    });
    if (!task) {
      return c.json({ error: "Ambient task not found", status: 404 }, 404);
    }
    try {
      deps.orchestrator.recordAudit({
        taskId: task.id,
        action: "hold",
        boundary: task.boundary,
      });
    } catch {
      /* audit is best-effort */
    }
    return c.json({ ok: true, task });
  });

  app.post("/api/v1/ambient/tasks/:id/dispatch", async (c) => {
    if (!deps.ambientStore || !deps.executorQueue) {
      return c.json(
        { error: "Ambient dispatch dependencies not configured", status: 404 },
        404,
      );
    }

    try {
      const body = await c.req.json();
      const parsed = ambientDispatchRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid ambient dispatch request", status: 400 },
          400,
        );
      }

      const result = await dispatchAmbientTask({
        store: deps.ambientStore,
        executorQueue: deps.executorQueue,
        taskManager: deps.taskManager,
        orchestrator: deps.orchestrator,
        tasksDir: deps.tasksDir,
        taskId: c.req.param("id"),
        request: parsed.data,
        crews: ambientCrews,
        agentRunnerType: deps.agentRunnerType,
      });

      if (!result) {
        return c.json({ error: "Ambient task not found", status: 404 }, 404);
      }

      try {
        deps.orchestrator.recordAudit({
          taskId: result.taskId,
          action: "dispatch",
          boundary: result.ambientTask.boundary,
          packetId: result.packet.packetId,
        });
      } catch {
        /* audit is best-effort */
      }

      return c.json(
        {
          ok: true,
          task: result.ambientTask,
          packet: result.packet,
          taskId: result.taskId,
        },
        202,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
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
      const entries = deps.ambientStore.listShortTermMemory(
        boundaryResult.value,
      );
      return c.json({ entries });
    } catch (_err) {
      return c.json(
        { error: "Failed to list short-term memory entries", status: 500 },
        500,
      );
    }
  });

  app.post("/api/v1/ambient/memory/short-term", async (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    try {
      const body = await c.req.json();
      const parsed = ambientCreateShortTermMemoryRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid short-term memory request", status: 400 },
          400,
        );
      }

      const entry = createShortTermMemoryEntry(parsed.data);
      deps.ambientStore.saveShortTermMemory(entry);
      return c.json({ ok: true, entry }, 201);
    } catch (_err) {
      return c.json(
        { error: "Failed to save short-term memory entry", status: 500 },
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
      const entries = deps.ambientStore.listLongTermMemory(
        boundaryResult.value,
      );
      return c.json({ entries });
    } catch (_err) {
      return c.json(
        { error: "Failed to list long-term memory entries", status: 500 },
        500,
      );
    }
  });

  app.get("/api/v1/ambient/memory/promotion-candidates", (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    const boundaryResult = getBoundaryQuery(c);
    if (!boundaryResult.ok) {
      return boundaryResult.response;
    }

    try {
      const all = deps.ambientStore.listPromotionCandidates(
        boundaryResult.value,
      );
      const candidates = all.filter(
        (candidate) => candidate.status === "pending",
      );
      return c.json({ ok: true, candidates });
    } catch (_err) {
      return c.json(
        { error: "Failed to list promotion candidates", status: 500 },
        500,
      );
    }
  });

  app.post("/api/v1/ambient/memory/promote", async (c) => {
    if (!deps.ambientStore) {
      return c.json({ error: "AmbientStore not configured", status: 404 }, 404);
    }

    try {
      const body = await c.req.json();
      const parsed = ambientPromoteMemoryRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "Invalid memory promotion request", status: 400 },
          400,
        );
      }

      const entry = promoteShortTermMemory({
        store: deps.ambientStore,
        entryIds: parsed.data.entryIds,
        fact: parsed.data.fact,
        kind: parsed.data.kind,
      });

      if (!entry) {
        return c.json({ error: "Memory entries not found", status: 404 }, 404);
      }

      markMatchingPromotionCandidate(
        deps.ambientStore,
        parsed.data.entryIds,
        parsed.data.fact,
        parsed.data.kind,
        "approved",
      );

      return c.json({ ok: true, entry }, 201);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      return c.json({ error: message, status: 400 }, 400);
    }
  });

  app.post(
    "/api/v1/ambient/memory/promotion-candidates/:id/reject",
    async (c) => {
      if (!deps.ambientStore) {
        return c.json(
          { error: "AmbientStore not configured", status: 404 },
          404,
        );
      }

      const candidateId = c.req.param("id");
      try {
        const candidate = deps.ambientStore
          .listPromotionCandidates()
          .find((c) => c.id === candidateId);
        if (!candidate) {
          return c.json(
            { error: "Promotion candidate not found", status: 404 },
            404,
          );
        }

        const rejected: PromotionCandidate = {
          ...candidate,
          status: "rejected",
        };
        deps.ambientStore.savePromotionCandidate(rejected);
        return c.json({ ok: true, candidate: rejected });
      } catch (_err) {
        return c.json(
          { error: "Failed to reject promotion candidate", status: 500 },
          500,
        );
      }
    },
  );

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
      const issues = validateTaskPacketPolicy(parsed.data);
      if (issues.length > 0) {
        return c.json(
          {
            error: "Task packet policy validation failed",
            details: issues
              .map((issue) => `${issue.field}: ${issue.message}`)
              .join("; "),
            status: 400,
          },
          400,
        );
      }
      const runtimeIssues = validateTaskPacketAgainstRuntime({
        packet: parsed.data,
        agentRunnerType: deps.agentRunnerType,
      });
      if (runtimeIssues.length > 0) {
        return c.json(
          {
            error: "Task packet runtime validation failed",
            details: runtimeIssues.join("; "),
            status: 400,
          },
          400,
        );
      }

      deps.executorQueue.enqueue(parsed.data);
      const task = await deps.taskManager.createTaskFromTaskPacket(
        parsed.data,
        deps.tasksDir,
      );
      deps.orchestrator.refresh().catch(() => {});
      return c.json(
        { ok: true, packetId: parsed.data.packetId, taskId: task.id },
        202,
      );
    } catch (_err) {
      return c.json(
        { error: "Failed to enqueue task packet", status: 500 },
        500,
      );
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

  // ---------------------------------------------------------------------------
  // Audit log endpoint
  // ---------------------------------------------------------------------------

  // GET /api/v1/audit-log — List audit log entries
  app.get("/api/v1/audit-log", (c) => {
    const store = deps.orchestrator.getAuditLogStore();
    if (!store) {
      return c.json({ ok: true, entries: [] });
    }

    const taskId = c.req.query("taskId") || undefined;
    const boundaryRaw = c.req.query("boundary");
    const boundaryResult = boundaryRaw
      ? boundarySchema.safeParse(boundaryRaw)
      : null;
    const boundary = boundaryResult?.success ? boundaryResult.data : undefined;
    const limitRaw = c.req.query("limit");
    const limit = limitRaw ? Number(limitRaw) : 50;

    const entries = store.list({ taskId, boundary, limit });
    return c.json({ ok: true, entries });
  });

  return app;
}
