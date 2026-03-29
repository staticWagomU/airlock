import { EventEmitter } from "node:events";
import {
  type AgentRunner,
  type AgentSession,
  type AggregateTotals,
  createLiveSession,
  type InboxEntry,
  isTerminalState,
  type LiveSession,
  type MemoryStore,
  type RateLimitSnapshot,
  type RetryEntry,
  type RunAttempt,
  type RunAttemptPhase,
  type RunningEntry,
  type RuntimeSnapshot,
  type ServerEvent,
  type SubAgentTask,
  type TaskMarkdown,
  type TokenUsage,
  type TriageResult,
  type WorkflowConfig,
} from "@symphony/shared";
import type { AmbientMonitor } from "./ambient-monitor.js";
import { createMemoryTools, createSubAgentTools } from "./built-in-tools.js";
import type { ContextCompressor } from "./context-compressor.js";
import {
  ReconciliationCancelError,
  StallError,
  TurnTimeoutError,
} from "./errors.js";
import type { MCPManager } from "./mcp-manager.js";
import type { PromptBuilder } from "./prompt-builder.js";
import type { SubAgentManager } from "./sub-agent-manager.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import type { TriageEngine } from "./triage-engine.js";
import type { WorkspaceManager } from "./workspace-manager.js";

export interface OrchestratorDeps {
  monitor: AmbientMonitor;
  triage: TriageEngine;
  taskManager: TaskMarkdownManager;
  workspaceManager: WorkspaceManager;
  agentRunner: AgentRunner;
  config: WorkflowConfig;
  tasksDir: string;

  // 新規追加（全て optional）
  promptBuilder?: PromptBuilder;
  subAgentManager?: SubAgentManager;
  mcpManager?: MCPManager;
  memoryStore?: MemoryStore;
  contextCompressor?: ContextCompressor;
}

/**
 * Core orchestrator: state machine + polling loop.
 * Manages task lifecycle from inbox to agent execution.
 */
export class Orchestrator extends EventEmitter {
  private readonly deps: OrchestratorDeps;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  // In-memory state
  private running: Map<string, RunningEntry> = new Map();
  private claimed: Set<string> = new Set();
  private retryAttempts: Map<string, RetryEntry> = new Map();
  private retryHistory: Map<string, number> = new Map();
  private _pendingTriage: InboxEntry[] = [];
  private awaitingDecision: Map<string, TriageResult> = new Map();
  private tokenTotals: TokenUsage = { input: 0, output: 0, total: 0 };
  private completed: Set<string> = new Set();
  private codexTotals: AggregateTotals = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    secondsRunning: 0,
  };
  private codexRateLimits: RateLimitSnapshot | null = null;

  constructor(deps: OrchestratorDeps) {
    super();
    this.deps = deps;

    // Subscribe to monitor for new inbox entries
    this.deps.monitor.onNewEntries((entries) => {
      for (const entry of entries) {
        this._pendingTriage.push(entry);
      }
    });

    // Register built-in tools with PromptBuilder
    this.registerBuiltInTools();
  }

  /**
   * Register built-in tools (memory, sub-agent, MCP) with the PromptBuilder.
   */
  private registerBuiltInTools(): void {
    const { promptBuilder, memoryStore, subAgentManager, mcpManager } =
      this.deps;
    if (!promptBuilder) return;

    if (memoryStore) {
      for (const tool of createMemoryTools(memoryStore)) {
        promptBuilder.addTool(tool);
      }
    }

    if (subAgentManager) {
      for (const tool of createSubAgentTools(subAgentManager)) {
        promptBuilder.addTool(tool);
      }
    }

    if (mcpManager) {
      for (const tool of mcpManager.getTools()) {
        promptBuilder.addTool(tool);
      }
    }
  }

  /**
   * Start the polling loop.
   */
  start(): void {
    // SPEC §8.6: Clean up terminal task workspaces at startup
    this.startupTerminalCleanup().catch(() => {});

    // Execute first tick immediately
    this.tick().catch(() => {});

    this.intervalId = setInterval(() => {
      this.tick().catch(() => {});
    }, this.deps.config.polling.interval_ms);
  }

  /**
   * Clean up workspaces for tasks in terminal states.
   * SPEC §8.6: run once at startup before first tick.
   */
  private async startupTerminalCleanup(): Promise<void> {
    try {
      const allTasks = await this.deps.taskManager.listTasks(
        this.deps.tasksDir,
      );
      for (const task of allTasks) {
        if (isTerminalState(task.state)) {
          try {
            await this.deps.workspaceManager.removeWorkspace(task);
          } catch {
            // Workspace cleanup failure is non-fatal, continue
          }
        }
      }
    } catch {
      // Fetch error → log warning, continue startup
    }
  }

  /**
   * Stop the polling loop.
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Get a snapshot of the current runtime state.
   * subAgents は SubAgentManager が設定されている場合のみ含まれる。
   */
  getSnapshot(): RuntimeSnapshot & { subAgents?: SubAgentTask[] } {
    const snapshot: RuntimeSnapshot & { subAgents?: SubAgentTask[] } = {
      pollIntervalMs: this.deps.config.polling.interval_ms,
      maxConcurrentAgents: this.deps.config.agent.max_concurrent_agents,
      running: Object.fromEntries(this.running),
      claimed: Array.from(this.claimed),
      retryAttempts: Object.fromEntries(this.retryAttempts),
      pendingTriage: [...this._pendingTriage],
      awaitingDecision: Array.from(this.awaitingDecision.values()),
      tokenTotals: { ...this.tokenTotals },
      completed: Array.from(this.completed),
      codexTotals: { ...this.codexTotals },
      codexRateLimits: this.codexRateLimits,
      timestamp: new Date().toISOString(),
    };

    if (this.deps.subAgentManager) {
      snapshot.subAgents = this.deps.subAgentManager.list();
    }

    return snapshot;
  }

  /**
   * Handle a triage decision (approve, reject, or hold).
   */
  async handleTriageDecision(
    taskId: string,
    decision: "approve" | "reject" | "hold",
  ): Promise<void> {
    const triageResult = this.awaitingDecision.get(taskId);
    if (!triageResult) {
      throw new Error(`No pending decision for task ${taskId}`);
    }

    if (decision === "approve") {
      // Create task from entry
      const task = await this.deps.taskManager.createTaskFromInboxEntry(
        triageResult.entry,
        this.deps.tasksDir,
      );
      this.awaitingDecision.delete(taskId);

      this.emitEvent({
        type: "task-status-update",
        taskId: task.id,
        oldState: "pending_triage",
        newState: "unclaimed",
        timestamp: new Date().toISOString(),
      });
    } else if (decision === "reject") {
      this.awaitingDecision.delete(taskId);

      this.emitEvent({
        type: "task-status-update",
        taskId,
        oldState: "awaiting_decision",
        newState: "cancelled",
        timestamp: new Date().toISOString(),
      });
    }
    // "hold" keeps the entry in awaitingDecision
  }

  /**
   * Hot-reload configuration from WORKFLOW.md.
   * Restarts polling loop if interval changed.
   * Updates max concurrent agents and retry backoff.
   */
  updateConfig(newConfig: WorkflowConfig): void {
    const oldIntervalMs = this.deps.config.polling.interval_ms;

    // Update stored config
    this.deps.config = newConfig;

    // Restart polling loop if interval changed
    if (oldIntervalMs !== newConfig.polling.interval_ms && this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = setInterval(
        () => this.tick().catch(() => {}),
        newConfig.polling.interval_ms,
      );
    }
  }

  /**
   * Immediately execute a polling cycle.
   */
  async refresh(): Promise<void> {
    await this.tick();
  }

  /**
   * One polling cycle — SPEC §8.1 compliant ordering.
   *
   * 1. reconcile()           — SPEC §8.1 step 1
   * 2. validateConfig()      — SPEC §8.1 step 2 (skip dispatch on failure)
   * 3. processPendingTriage() — project-specific
   * 4. fetchCandidates()     — SPEC §8.1 step 3
   * 5. sortForDispatch()     — SPEC §8.1 step 4
   * 6. dispatch()            — SPEC §8.1 step 5
   */
  private async tick(): Promise<void> {
    // Step 1: Reconcile (always runs, even if config invalid)
    await this.reconcile();

    // Step 2: Validate config (skip dispatch on failure)
    if (!this.validateConfig()) {
      return;
    }

    // Step 3: Process pending triage (project-specific)
    await this.processPendingTriage();

    // Step 4-6: Fetch, sort, dispatch
    const candidates = await this.fetchCandidates();
    const sorted = this.sortForDispatch(candidates);
    await this.dispatch(sorted);
  }

  /**
   * Validate runtime configuration.
   * SPEC §8.1 step 2: skip dispatch if config is invalid.
   */
  private validateConfig(): boolean {
    const { config } = this.deps;

    // Check tracker kind is set
    if (!config.tracker.kind) return false;

    // Check workspace root is set
    if (!config.workspace.root) return false;

    // Check polling interval is positive
    if (config.polling.interval_ms <= 0) return false;

    return true;
  }

  /**
   * Process pending triage entries through the triage engine.
   */
  private async processPendingTriage(): Promise<void> {
    const entries = [...this._pendingTriage];
    this._pendingTriage = [];

    for (const entry of entries) {
      const result = await this.deps.triage.analyze(entry);
      const tempId = crypto.randomUUID().slice(0, 8);
      this.awaitingDecision.set(tempId, result);

      this.emitEvent({
        type: "needs-decision",
        taskId: tempId,
        entry: result.entry,
        suggestion: result.suggestion,
        confidence: result.confidence,
        reason: result.reason,
        timestamp: new Date().toISOString(),
      });
    }
  }

  /**
   * Reconcile running tasks: check status, handle stalls, clean up terminal states.
   * SPEC §8.5: Part A (stall detection) + Part B (status check).
   */
  private async reconcile(): Promise<void> {
    // Part A: Stall detection (SPEC §8.5)
    this.reconcileStalls();

    // Part B: Status reconciliation
    for (const [taskId, entry] of this.running) {
      const status = await this.deps.agentRunner.getStatus(entry.session);

      if (status === "completed") {
        this.cancelAndRemoveRunning(taskId, {
          cancel: false,
          cleanupSubAgents: true,
        });

        const usage = await this.deps.agentRunner.getTokenUsage(entry.session);
        this.tokenTotals.input += usage.input;
        this.tokenTotals.output += usage.output;
        this.tokenTotals.total += usage.total;

        this.emitEvent({
          type: "task-status-update",
          taskId,
          oldState: "running",
          newState: "done",
          timestamp: new Date().toISOString(),
        });

        // SPEC §7.3: Normal exit → continuation retry (fixed 1s delay)
        this.retryHistory.set(taskId, 1);
        this.scheduleRetry(taskId, entry.task.id, 1, null, true);
      } else if (status === "failed") {
        this.cancelAndRemoveRunning(taskId, {
          cancel: false,
          cleanupSubAgents: true,
        });

        // SPEC §7.3: Abnormal exit → exponential backoff retry
        const previousAttempt = this.retryHistory.get(taskId) ?? 0;
        const attempt = previousAttempt + 1;
        this.retryHistory.set(taskId, attempt);

        this.scheduleRetry(
          taskId,
          entry.task.id,
          attempt,
          "Agent execution failed",
          false,
        );

        this.emitEvent({
          type: "task-status-update",
          taskId,
          oldState: "running",
          newState: "retry_queued",
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Part C: Tracker state refresh (SPEC §8.5 Part B)
    await this.reconcileTrackerStates();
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
    const entry = this.running.get(taskId);
    if (!entry) return;
    if (options.cancel) {
      this.deps.agentRunner.cancel(entry.session).catch(() => {});
    }
    this.running.delete(taskId);
    if (options.cleanupSubAgents) {
      this.deps.subAgentManager?.cleanup(taskId);
    }
  }

  /**
   * Detect stalled agents and cancel them.
   * SPEC §8.5 Part A: check lastAgentTimestamp against stall_timeout_ms.
   */
  private reconcileStalls(): void {
    const stallTimeoutMs = this.deps.config.codex?.stall_timeout_ms ?? 300000;
    if (stallTimeoutMs <= 0) return; // SPEC: disabled when 0

    const now = Date.now();
    for (const [taskId, entry] of this.running) {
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
        const previousAttempt = this.retryHistory.get(taskId) ?? 0;
        const attempt = previousAttempt + 1;
        this.retryHistory.set(taskId, attempt);

        this.scheduleRetry(
          taskId,
          entry.task.id,
          attempt,
          "Agent stalled",
          false,
        );

        this.emitEvent({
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
    for (const [taskId, entry] of this.running) {
      try {
        const allTasks = await this.deps.taskManager.listTasks(
          this.deps.tasksDir,
        );
        const currentTask = allTasks.find((t) => t.id === taskId);

        if (!currentTask) {
          // Task deleted externally → terminate without sub-agent cleanup, release claim
          this.cancelAndRemoveRunning(taskId, {
            cancel: true,
            cleanupSubAgents: false,
          });
          this.releaseClaim(taskId);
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
          this.releaseClaim(taskId);
          continue;
        }

        const activeStates = this.deps.config.tracker.active_states;
        if (!activeStates.includes(currentTask.state)) {
          // Task is no longer in active state → terminate without sub-agent cleanup
          this.cancelAndRemoveRunning(taskId, {
            cancel: true,
            cleanupSubAgents: false,
          });
          this.releaseClaim(taskId);
          continue;
        }

        // Still active → update in-memory task snapshot
        Object.assign(entry, { task: currentTask });
      } catch {
        // On error → keep worker running, try next tick (SPEC: resilient)
        continue;
      }
    }
  }

  /**
   * Schedule a retry for a task.
   * SPEC §8.4: continuation = fixed 1s delay, failure = exponential backoff.
   */
  private scheduleRetry(
    taskId: string,
    identifier: string,
    attempt: number,
    error: string | null,
    isContinuation: boolean,
  ): void {
    // Cancel existing timer (SPEC §8.4)
    const existing = this.retryAttempts.get(taskId);
    if (existing?.timerHandle != null) {
      clearTimeout(existing.timerHandle as ReturnType<typeof setTimeout>);
    }

    const delay = isContinuation
      ? 1000 // SPEC: fixed 1s for continuation
      : Math.min(
          10000 * 2 ** (attempt - 1),
          this.deps.config.agent.max_retry_backoff_ms,
        );

    const timerHandle = setTimeout(() => {
      this.handleRetryFired(taskId).catch(() => {});
    }, delay);

    this.retryAttempts.set(taskId, {
      taskId,
      identifier,
      attempt,
      dueAtMs: Date.now() + delay,
      timerHandle,
      error,
      isContinuation,
    });
  }

  /**
   * Handle a retry timer firing.
   * SPEC §8.4: re-evaluate eligibility before dispatching.
   */
  private async handleRetryFired(taskId: string): Promise<void> {
    this.retryAttempts.delete(taskId);

    try {
      const allTasks = await this.deps.taskManager.listTasks(
        this.deps.tasksDir,
      );
      const task = allTasks.find((t) => t.id === taskId);

      if (!task) {
        // Task no longer exists → release claim
        this.releaseClaim(taskId);
        return;
      }

      const activeStates = this.deps.config.tracker.active_states;
      if (!activeStates.includes(task.state)) {
        // Task is no longer active → release claim
        this.releaseClaim(taskId);
        return;
      }

      if (this.hasAvailableSlot(task)) {
        // Dispatch directly
        await this.dispatch([task]);
      } else {
        // No slots available → requeue
        const attempt = this.retryHistory.get(taskId) ?? 1;
        this.scheduleRetry(
          taskId,
          task.id,
          attempt,
          "no available slots",
          false,
        );
      }
    } catch {
      // On error → release claim
      this.releaseClaim(taskId);
    }
  }

  /**
   * Release all claims and tracking for a task.
   * SPEC §8.4: cleanup when task is no longer eligible.
   */
  private releaseClaim(taskId: string): void {
    this.claimed.delete(taskId);
    this.running.delete(taskId);
    const entry = this.retryAttempts.get(taskId);
    if (entry?.timerHandle != null) {
      clearTimeout(entry.timerHandle as ReturnType<typeof setTimeout>);
    }
    this.retryAttempts.delete(taskId);
    this.completed.add(taskId);
  }

  /**
   * Check if a task is blocked by non-terminal dependencies.
   * SPEC §8.2: "If the issue state is Todo, do not dispatch when any blocker is non-terminal."
   * In this project, "unclaimed" corresponds to SPEC's "Todo".
   */
  private async isBlockedByNonTerminal(task: TaskMarkdown): Promise<boolean> {
    if (task.state !== "unclaimed") return false;
    if (!task.blocked_by || task.blocked_by.length === 0) return false;

    try {
      const allTasks = await this.deps.taskManager.listTasks(
        this.deps.tasksDir,
      );
      const taskMap = new Map(allTasks.map((t) => [t.id, t]));

      for (const blockerId of task.blocked_by) {
        const blocker = taskMap.get(blockerId);
        if (blocker && !isTerminalState(blocker.state)) {
          return true;
        }
      }
    } catch {
      // On error, assume not blocked (resilient approach)
    }

    return false;
  }

  /**
   * Fetch unclaimed tasks from the tasks directory.
   */
  private async fetchCandidates(): Promise<TaskMarkdown[]> {
    try {
      const allTasks = await this.deps.taskManager.listTasks(
        this.deps.tasksDir,
      );
      const candidates = allTasks.filter(
        (t) =>
          t.state === "unclaimed" &&
          !this.claimed.has(t.id) &&
          !this.running.has(t.id),
      );

      // SPEC §8.2: Filter out tasks blocked by non-terminal dependencies
      const unblocked: TaskMarkdown[] = [];
      for (const task of candidates) {
        const blocked = await this.isBlockedByNonTerminal(task);
        if (!blocked) {
          unblocked.push(task);
        }
      }
      return unblocked;
    } catch {
      return [];
    }
  }

  /**
   * Sort candidates per SPEC §8.2:
   * 1. priority ascending (null sorts last)
   * 2. created_at oldest first
   * 3. identifier (id) lexicographic tie-breaker
   */
  private sortForDispatch(candidates: TaskMarkdown[]): TaskMarkdown[] {
    return [...candidates].sort((a, b) => {
      // Priority ascending, null sorts last
      const pa = a.priority ?? Number.MAX_SAFE_INTEGER;
      const pb = b.priority ?? Number.MAX_SAFE_INTEGER;
      if (pa !== pb) return pa - pb;
      // created_at oldest first
      const ca = a.created_at.localeCompare(b.created_at);
      if (ca !== 0) return ca;
      // Lexicographic tie-breaker
      return a.id.localeCompare(b.id);
    });
  }

  /**
   * Check if there is an available execution slot for a task.
   * SPEC §8.3: global limit + per-state limit.
   */
  private hasAvailableSlot(task: TaskMarkdown): boolean {
    // Global limit
    if (this.running.size >= this.deps.config.agent.max_concurrent_agents) {
      return false;
    }
    // Per-state limit (SPEC §8.3)
    const byState = this.deps.config.agent.max_concurrent_agents_by_state;
    const stateKey = task.state.toLowerCase();
    const stateLimit = byState[stateKey];
    if (stateLimit != null) {
      let count = 0;
      for (const entry of this.running.values()) {
        if (entry.task.state.toLowerCase() === stateKey) {
          count++;
        }
      }
      if (count >= stateLimit) {
        return false;
      }
    }
    return true;
  }

  /**
   * Dispatch tasks to agent runners via workerAttempt.
   * SPEC §8.3: check per-candidate slot availability.
   */
  private async dispatch(candidates: TaskMarkdown[]): Promise<void> {
    for (const task of candidates) {
      if (!this.hasAvailableSlot(task)) {
        continue;
      }

      this.claimed.add(task.id);
      this.emitEvent({
        type: "task-status-update",
        taskId: task.id,
        oldState: "unclaimed",
        newState: "claimed",
        timestamp: new Date().toISOString(),
      });

      const attempt = this.retryHistory.get(task.id) ?? null;
      // Fire and forget
      this.workerAttempt(task, attempt).catch(() => {});
    }
  }

  /**
   * Map an error to its corresponding RunAttempt terminal phase.
   */
  private mapErrorToPhase(error: unknown): RunAttemptPhase {
    if (error instanceof TurnTimeoutError) return "timed_out";
    if (error instanceof StallError) return "stalled";
    if (error instanceof ReconciliationCancelError)
      return "canceled_by_reconciliation";
    return "failed";
  }

  /**
   * Execute a worker attempt through 11 phases.
   * SPEC §7.2: Each phase transitions the RunAttempt explicitly.
   */
  private async workerAttempt(
    task: TaskMarkdown,
    attempt: number | null,
  ): Promise<void> {
    const runAttempt: RunAttempt = {
      taskId: task.id,
      taskIdentifier: task.id,
      attempt,
      workspacePath: "",
      startedAt: new Date().toISOString(),
      phase: "preparing_workspace",
    };

    let session: AgentSession | null = null;
    let liveSession: LiveSession | null = null;

    try {
      // Phase 1: preparing_workspace
      runAttempt.phase = "preparing_workspace";
      const { path: workspacePath } =
        await this.deps.workspaceManager.createWorkspace(task);
      runAttempt.workspacePath = workspacePath;

      // SPEC §9.4: before_run hook
      if (this.deps.config.hooks.before_run) {
        await this.deps.workspaceManager.runHook(
          this.deps.config.hooks.before_run,
          workspacePath,
          this.deps.config.hooks.timeout_ms,
        );
      }

      // Phase 2: building_prompt
      runAttempt.phase = "building_prompt";
      const prompt = await this.buildPrompt(task);

      // Phase 3: launching_agent_process
      runAttempt.phase = "launching_agent_process";
      session = await this.deps.agentRunner.initialize(workspacePath, task, {
        readTimeoutMs: this.deps.config.codex?.read_timeout_ms,
        approvalPolicy: this.deps.config.codex?.approval_policy as
          | "never"
          | "on-failure"
          | "on-request"
          | undefined,
        sandboxMode: this.deps.config.codex?.thread_sandbox as
          | "workspace-write"
          | "read-only"
          | "full-access"
          | undefined,
      });

      // Phase 4: initializing_session
      runAttempt.phase = "initializing_session";
      liveSession = createLiveSession(session.threadId, session.turnId);

      // Register in running map with full RunningEntry
      const startedAt = new Date().toISOString();
      this.running.set(task.id, {
        task,
        session,
        liveSession,
        runAttempt,
        startedAt,
      });

      this.emitEvent({
        type: "task-status-update",
        taskId: task.id,
        oldState: "claimed",
        newState: "running",
        timestamp: new Date().toISOString(),
      });

      // Phase 5: streaming_turn (multi-turn loop)
      runAttempt.phase = "streaming_turn";
      const maxTurns = this.deps.config.agent.max_turns ?? 20;

      for (let turn = 0; turn < maxTurns; turn++) {
        const turnPrompt =
          turn === 0 ? prompt : "Continue working on the task.";

        liveSession.turnCount = turn + 1;

        await this.consumeAgentEvents(task.id, session, turnPrompt);

        // Check if task is still active after turn
        const status = await this.deps.agentRunner.getStatus(session);
        if (status !== "running") break;

        // Check if task state changed externally
        try {
          const allTasks = await this.deps.taskManager.listTasks(
            this.deps.tasksDir,
          );
          const currentTask = allTasks.find((t) => t.id === task.id);
          if (
            !currentTask ||
            !this.deps.config.tracker.active_states.includes(
              currentTask.state,
            )
          ) {
            break;
          }
        } catch {
          // On error, continue with next turn
        }
      }

      // Phase 6: finishing
      runAttempt.phase = "finishing";

      // Phase 7: succeeded
      runAttempt.phase = "succeeded";
    } catch (error) {
      runAttempt.phase = this.mapErrorToPhase(error);
      runAttempt.error =
        error instanceof Error ? error.message : String(error);
    } finally {
      // Run after_run hook (best-effort)
      if (this.deps.config.hooks.after_run && runAttempt.workspacePath) {
        try {
          await this.deps.workspaceManager.runHook(
            this.deps.config.hooks.after_run,
            runAttempt.workspacePath,
            this.deps.config.hooks.timeout_ms,
          );
        } catch {
          // after_run failures are non-fatal
        }
      }

      // Update codexTotals
      if (session) {
        const usage = await this.deps.agentRunner.getTokenUsage(session);
        this.codexTotals.inputTokens += usage.input;
        this.codexTotals.outputTokens += usage.output;
        this.codexTotals.totalTokens += usage.total;
      }
      if (liveSession) {
        const startMs = new Date(runAttempt.startedAt).getTime();
        this.codexTotals.secondsRunning += (Date.now() - startMs) / 1000;
      }
    }
  }

  /**
   * Build a prompt for a task using PromptBuilder if available.
   */
  private async buildPrompt(task: TaskMarkdown): Promise<string> {
    if (!this.deps.promptBuilder) return "";
    const attempt = this.retryHistory.get(task.id) ?? 0;
    // Use a simple default template; in production this would come from WorkflowDefinition
    const template =
      "Task: {{ task.source_line }}\nPriority: {{ task.priority }}{% if attempt %}\nAttempt: {{ attempt }}{% endif %}{% if memory %}\nMemory:\n{{ memory }}{% endif %}{% if available_tools.size > 0 %}\nTools: {{ available_tools | join: ', ' }}{% endif %}";
    return this.deps.promptBuilder.build(task, template, attempt || undefined);
  }

  /**
   * Consume agent events from an async iterator.
   * SPEC §10.6: wraps agent execution with turn_timeout_ms.
   * SPEC §4.1.6: updates LiveSession on each event.
   */
  private async consumeAgentEvents(
    taskId: string,
    session: AgentSession,
    prompt: string,
  ): Promise<void> {
    const turnTimeoutMs = this.deps.config.codex?.turn_timeout_ms ?? 3600000;

    const runAgent = async () => {
      const iterator = this.deps.agentRunner.run(session, prompt);
      for await (const event of iterator) {
        // 7.22: Update LiveSession on each event
        this.updateLiveSession(taskId, event);

        if (event.type === "log") {
          this.emitEvent({
            type: "agent-log-stream",
            taskId,
            sessionId: session.sessionId,
            message: String(event.payload.message ?? ""),
            timestamp: event.timestamp,
          });
        }
      }
    };

    if (turnTimeoutMs > 0) {
      const timeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new TurnTimeoutError()), turnTimeoutMs);
      });
      await Promise.race([runAgent(), timeout]);
    } else {
      await runAgent();
    }
  }

  /**
   * Update LiveSession fields from an agent event.
   * SPEC §4.1.6: real-time tracking of agent activity.
   */
  private updateLiveSession(
    taskId: string,
    event: {
      type: string;
      timestamp: string;
      payload: Record<string, unknown>;
    },
  ): void {
    const entry = this.running.get(taskId);
    if (!entry?.liveSession) return;

    const ls = entry.liveSession;
    ls.lastAgentEvent = event.type;
    ls.lastAgentTimestamp = event.timestamp;

    if (event.type === "log") {
      const message = String(event.payload.message ?? "");
      ls.lastAgentMessage = message.slice(0, 200);
    }

    if (event.type === "token-usage") {
      // SPEC §13.5: track deltas to avoid double-counting
      const input = Number(event.payload.input ?? 0);
      const output = Number(event.payload.output ?? 0);
      const total = Number(event.payload.total ?? 0);

      ls.lastReportedInputTokens = ls.inputTokens;
      ls.lastReportedOutputTokens = ls.outputTokens;
      ls.lastReportedTotalTokens = ls.totalTokens;

      ls.inputTokens += input;
      ls.outputTokens += output;
      ls.totalTokens += total;
    }
  }

  /**
   * Emit a server event to all listeners.
   */
  private emitEvent(event: ServerEvent): void {
    this.emit("event", event);
  }
}
