import {
  type AgentRunner,
  isTerminalState,
  type RunningEntry,
  type ServerEvent,
  type TaskLock,
  type TaskMarkdown,
  type TokenUsage,
} from "@symphony/shared";
import type { LeaseManager } from "./lease-manager.js";
import type { RetryManager } from "./retry-manager.js";
import type { SubAgentManager } from "./sub-agent-manager.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import type { WorkerRegistry } from "./worker-registry.js";
import type { WorkspaceManager } from "./workspace-manager.js";
import type { WsServer } from "./ws-server.js";

export interface ReconciliationDeps {
  // Shared mutable state (owned by orchestrator, passed by reference)
  running: Map<string, RunningEntry>;
  claimed: Set<string>;
  tokenTotals: TokenUsage;

  // Services
  agentRunner: AgentRunner;
  taskManager: TaskMarkdownManager;
  workspaceManager: WorkspaceManager;
  retryManager: RetryManager;
  tasksDir: string;

  // Config accessors
  getStallTimeoutMs: () => number;
  getActiveStates: () => string[];
  getLockHolder: () => string;

  // Optional services
  subAgentManager?: SubAgentManager;
  workerRegistry?: WorkerRegistry;
  leaseManager?: LeaseManager;
  wsServer?: WsServer;
  taskLock?: TaskLock;

  // Callbacks
  releaseClaim: (taskId: string) => void;
  emitEvent: (event: ServerEvent) => void;
}

export class ReconciliationEngine {
  private readonly deps: ReconciliationDeps;

  constructor(deps: ReconciliationDeps) {
    this.deps = deps;
  }

  /**
   * Reconcile running tasks: check status, handle stalls, clean up terminal states.
   * SPEC §8.5: Part A (stall detection) + Part B (status check).
   */
  async reconcile(): Promise<void> {
    // Part A: Stall detection (SPEC §8.5)
    this.reconcileStalls();

    // Part B: Status reconciliation
    await this.reconcileAgentStatuses();

    // Part C: Tracker state refresh (SPEC §8.5 Part B)
    await this.reconcileTrackerStates();

    // Part D: Worker health check (Phase 4)
    this.reconcileWorkerHealth();

    // Part E: Expired lease recovery (Phase 4)
    this.reconcileExpiredLeases();
  }

  /**
   * Detect stalled agents and cancel them.
   * SPEC §8.5 Part A: check lastAgentTimestamp against stall_timeout_ms.
   */
  private reconcileStalls(): void {
    const stallTimeoutMs = this.deps.getStallTimeoutMs();
    if (stallTimeoutMs <= 0) return; // SPEC: disabled when 0

    const now = Date.now();
    for (const [taskId, entry] of this.deps.running) {
      // Use liveSession.lastAgentTimestamp if available, otherwise startedAt
      const lastActivity = entry.liveSession?.lastAgentTimestamp
        ? new Date(entry.liveSession.lastAgentTimestamp).getTime()
        : new Date(entry.startedAt).getTime();
      const elapsed = now - lastActivity;

      if (elapsed > stallTimeoutMs) {
        // Cancel the stalled worker
        this.cancelAndRemoveRunning(taskId, {
          cancel: true,
          cleanupSubAgents: true,
        });

        // Schedule retry with exponential backoff (not continuation)
        const previousAttempt =
          this.deps.retryManager.getHistoryCount(taskId) ?? 0;
        const attempt = previousAttempt + 1;
        this.deps.retryManager.setHistoryCount(taskId, attempt);

        this.deps.retryManager.scheduleRetry(
          taskId,
          entry.task.id,
          attempt,
          "Agent stalled",
          false,
        );

        this.deps.emitEvent({
          type: "task-status-update",
          taskId,
          oldState: "running",
          newState: "retry_queued",
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  /**
   * Check agent statuses for running tasks and handle completed/failed states.
   * SPEC §8.5: Status reconciliation — handles normal exit (continuation retry)
   * and abnormal exit (exponential backoff retry).
   */
  private async reconcileAgentStatuses(): Promise<void> {
    for (const [taskId, entry] of this.deps.running) {
      const status = await this.deps.agentRunner.getStatus(entry.session);

      if (status === "completed") {
        this.cancelAndRemoveRunning(taskId, {
          cancel: false,
          cleanupSubAgents: true,
        });

        const usage = await this.deps.agentRunner.getTokenUsage(entry.session);
        this.deps.tokenTotals.input += usage.input;
        this.deps.tokenTotals.output += usage.output;
        this.deps.tokenTotals.total += usage.total;

        this.deps.emitEvent({
          type: "task-status-update",
          taskId,
          oldState: "running",
          newState: "done",
          timestamp: new Date().toISOString(),
        });

        // SPEC §7.3: Normal exit → continuation retry (fixed 1s delay)
        this.deps.retryManager.setHistoryCount(taskId, 1);
        this.deps.retryManager.scheduleRetry(
          taskId,
          entry.task.id,
          1,
          null,
          true,
        );
      } else if (status === "failed") {
        this.cancelAndRemoveRunning(taskId, {
          cancel: false,
          cleanupSubAgents: true,
        });

        // SPEC §7.3: Abnormal exit → exponential backoff retry
        const previousAttempt =
          this.deps.retryManager.getHistoryCount(taskId) ?? 0;
        const attempt = previousAttempt + 1;
        this.deps.retryManager.setHistoryCount(taskId, attempt);

        this.deps.retryManager.scheduleRetry(
          taskId,
          entry.task.id,
          attempt,
          "Agent execution failed",
          false,
        );

        this.deps.emitEvent({
          type: "task-status-update",
          taskId,
          oldState: "running",
          newState: "retry_queued",
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  /**
   * Refresh tracker state for running tasks.
   * SPEC §8.5 Part B: re-read task markdown to detect external state changes.
   */
  private async reconcileTrackerStates(): Promise<void> {
    for (const [taskId, entry] of this.deps.running) {
      try {
        const allTasks = await this.deps.taskManager.listTasks(
          this.deps.tasksDir,
        );
        const currentTask = allTasks.find((t: TaskMarkdown) => t.id === taskId);

        if (!currentTask) {
          // Task deleted externally → terminate without sub-agent cleanup, release claim
          this.cancelAndRemoveRunning(taskId, {
            cancel: true,
            cleanupSubAgents: false,
          });
          this.deps.releaseClaim(taskId);
          continue;
        }

        if (isTerminalState(currentTask.state)) {
          // Task moved to terminal state externally → terminate + clean workspace
          this.cancelAndRemoveRunning(taskId, {
            cancel: true,
            cleanupSubAgents: true,
          });
          try {
            await this.deps.workspaceManager.removeWorkspace(currentTask);
          } catch {
            // Workspace cleanup failure is non-fatal
          }
          this.deps.releaseClaim(taskId);
          continue;
        }

        const activeStates = this.deps.getActiveStates();
        if (!activeStates.includes(currentTask.state)) {
          // Task is no longer in active state → terminate without sub-agent cleanup
          this.cancelAndRemoveRunning(taskId, {
            cancel: true,
            cleanupSubAgents: false,
          });
          this.deps.releaseClaim(taskId);
          continue;
        }

        // Still active → update in-memory task snapshot
        Object.assign(entry, { task: currentTask });
      } catch {}
    }
  }

  /**
   * Detect disconnected workers and recover their tasks.
   * Called during each tick cycle when WorkerRegistry is available.
   */
  private reconcileWorkerHealth(): void {
    if (!this.deps.workerRegistry || !this.deps.leaseManager) return;

    // Default heartbeat timeout: 90 seconds (matching PLANS.md)
    const timeoutMs = 90_000;

    const disconnected =
      this.deps.workerRegistry.detectDisconnected(timeoutMs);

    for (const worker of disconnected) {
      // Get all leases held by this disconnected worker
      const leases = this.deps.leaseManager.getByWorker(worker.workerId);

      for (const lease of leases) {
        this.deps.leaseManager.revoke(lease.leaseToken);
        this.reclaimTask(
          lease,
          `Worker ${worker.workerId} disconnected (heartbeat timeout)`,
        );
      }
    }
  }

  /**
   * Collect expired leases and recover their tasks.
   * Handles cases where lease TTL expires before worker reports back.
   */
  private reconcileExpiredLeases(): void {
    if (!this.deps.leaseManager) return;

    const expired = this.deps.leaseManager.collectExpired();

    for (const lease of expired) {
      this.reclaimTask(lease, "Lease expired");
    }
  }

  /**
   * Cancel a running agent and remove from running map.
   * Optionally cleans up sub-agents for the parent task.
   */
  private cancelAndRemoveRunning(
    taskId: string,
    options: { cancel: boolean; cleanupSubAgents: boolean } = {
      cancel: true,
      cleanupSubAgents: true,
    },
  ): void {
    const entry = this.deps.running.get(taskId);
    if (!entry) return;
    if (options.cancel) {
      this.deps.agentRunner.cancel(entry.session).catch(() => {});
    }
    this.deps.running.delete(taskId);
    if (options.cleanupSubAgents) {
      this.deps.subAgentManager?.cleanup(taskId);
    }
  }

  /**
   * Reclaim a single leased task: notify worker, release claim & lock, emit event.
   * Shared by reconcileWorkerHealth and reconcileExpiredLeases.
   */
  private reclaimTask(
    lease: { leaseToken: string; taskId: string; workerId: string },
    reason: string,
  ): void {
    // Send lease-revoked to worker (best-effort, worker may be unreachable)
    this.deps.wsServer?.sendToWorker(lease.workerId, {
      type: "lease-revoked",
      leaseToken: lease.leaseToken,
      taskId: lease.taskId,
      reason,
    });

    // Release the task claim so it can be re-dispatched
    this.deps.claimed.delete(lease.taskId);
    this.deps.taskLock?.release(lease.taskId, this.deps.getLockHolder());

    // Emit event for UI notification
    this.deps.emitEvent({
      type: "task-status-update",
      taskId: lease.taskId,
      oldState: "claimed",
      newState: "unclaimed",
      timestamp: new Date().toISOString(),
    });
  }
}
