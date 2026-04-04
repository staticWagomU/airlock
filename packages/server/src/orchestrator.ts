import { EventEmitter } from "node:events";
import {
  type AgentRunner,
  type AgentSession,
  type AggregateTotals,
  type AuditLogEntry,
  createLiveSession,
  type ExecutionProfile,
  type InboxEntry,
  isTerminalState,
  type LeaseInfo,
  type LiveSession,
  type MemoryStore,
  type RateLimitSnapshot,
  type RunAttempt,

  type RunningEntry,
  type RuntimeSnapshot,
  type ServerEvent,
  type SubAgentTask,
  type TaskLock,
  type TaskMarkdown,
  type TaskMode,
  type TaskState,
  type TokenUsage,
  type TriageResult,
  type WorkflowConfig,
} from "@symphony/shared";
import {
  type AgentRunnerConfig,
  createAgentRunnerFromProfile,
} from "./agent-runner-factory.js";
import type { AmbientMonitor } from "./ambient-monitor.js";
import { createMemoryTools, createSubAgentTools } from "./built-in-tools.js";
import { validateConfig as validateConfigPure } from "./config-validator.js";
import type { ContextCompressor } from "./context-compressor.js";
import type { DispatchTarget } from "./dispatch-strategy.js";
import { resolveDispatchTarget } from "./dispatch-strategy.js";
import {
  mapErrorToPhase as mapErrorToPhasePure,
  TurnTimeoutError,
} from "./errors.js";
import { resolveExecutionProfile } from "./execution-profile-resolver.js";
import type { LeaseManager } from "./lease-manager.js";
import type { MCPManager } from "./mcp-manager.js";
import {
  buildPacketPolicySummary,
  readPacketTaskRuntimeHints,
} from "./packet-task-runtime.js";
import { PermissionGuard } from "./permission-guard.js";
import type { PromptBuilder } from "./prompt-builder.js";
import { ReconciliationEngine } from "./reconciliation-engine.js";
import { RetryManager } from "./retry-manager.js";
import type { SubAgentManager } from "./sub-agent-manager.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import {
  fetchCandidates as fetchCandidatesPure,
  hasAvailableSlot as hasAvailableSlotPure,
  sortForDispatch as sortForDispatchPure,
} from "./task-selector.js";
import type { TriageEngine } from "./triage-engine.js";
import type { WorkerRegistry } from "./worker-registry.js";
import type { AuditLogStore } from "./audit-log-store.js";
import type { WorkspaceManager } from "./workspace-manager.js";
import type { WsServer } from "./ws-server.js";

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
  taskLock?: TaskLock;

  // Remote dispatch dependencies (all optional for backward compatibility)
  workerRegistry?: WorkerRegistry;
  leaseManager?: LeaseManager;
  wsServer?: WsServer;
  localHostname?: string; // defaults to "" (all tasks run locally)

  // Profile-aware dispatch (all optional for backward compatibility)
  executionProfiles?: ExecutionProfile[];
  defaultExecutionProfileId?: string;
  /** AgentRunnerConfig for creating per-profile runners (optional, needed only with executionProfiles) */
  agentRunnerConfig?: AgentRunnerConfig;

  // Audit log (optional)
  auditLogStore?: AuditLogStore;
}

/**
 * Core orchestrator: state machine + polling loop.
 * Manages task lifecycle from inbox to agent execution.
 */
export class Orchestrator extends EventEmitter {
  private readonly deps: OrchestratorDeps;
  private readonly lockHolder = "orchestrator";
  private readonly lockTtlMs = 300_000; // 5 minutes default
  private readonly localHostname: string;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  // In-memory state
  private running: Map<string, RunningEntry> = new Map();
  private claimed: Set<string> = new Set();
  private readonly retryManager: RetryManager;
  private readonly reconciliationEngine: ReconciliationEngine;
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
    this.localHostname = deps.localHostname ?? "";

    this.retryManager = new RetryManager({
      maxRetryBackoffMs: this.deps.config.agent.max_retry_backoff_ms,
      fetchTask: async (taskId) => {
        const allTasks = await this.listAllTasks();
        return allTasks.find((t) => t.id === taskId);
      },
      isActiveState: (state) =>
        this.deps.config.tracker.active_states.includes(state),
      hasAvailableSlot: (task) => this.hasAvailableSlot(task),
      dispatch: (tasks) => this.dispatch(tasks),
      releaseClaim: (taskId) => this.releaseClaim(taskId),
    });

    this.reconciliationEngine = new ReconciliationEngine({
      running: this.running,
      claimed: this.claimed,
      tokenTotals: this.tokenTotals,
      agentRunner: this.deps.agentRunner,
      taskManager: this.deps.taskManager,
      workspaceManager: this.deps.workspaceManager,
      retryManager: this.retryManager,
      tasksDir: this.deps.tasksDir,
      getStallTimeoutMs: () => this.deps.config.codex?.stall_timeout_ms ?? 300000,
      getActiveStates: () => this.deps.config.tracker.active_states,
      getLockHolder: () => this.lockHolder,
      subAgentManager: this.deps.subAgentManager,
      workerRegistry: this.deps.workerRegistry,
      leaseManager: this.deps.leaseManager,
      wsServer: this.deps.wsServer,
      taskLock: this.deps.taskLock,
      releaseClaim: (taskId) => this.releaseClaim(taskId),
      emitEvent: (event) => this.emitEvent(event),
    });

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

  private narrowSandboxMode(
    configMode:
      | "workspace-write"
      | "read-only"
      | "full-access"
      | undefined,
    packetFilesystemPermission?: "read_only" | "workspace_write",
  ): "workspace-write" | "read-only" | "full-access" | undefined {
    const packetMode =
      packetFilesystemPermission === "read_only"
        ? "read-only"
        : packetFilesystemPermission === "workspace_write"
          ? "workspace-write"
          : undefined;

    if (!configMode) return packetMode;
    if (!packetMode) return configMode;

    const rank = {
      "read-only": 0,
      "workspace-write": 1,
      "full-access": 2,
    } as const;

    return rank[packetMode] < rank[configMode] ? packetMode : configMode;
  }

  private assertLocalSandboxSupportsTask(
    task: TaskMarkdown,
    sandboxMode: "workspace-write" | "read-only" | "full-access" | undefined,
  ): void {
    if (task.required_network === "none") {
      throw new Error(
        "Task requires network=none but local runtime cannot physically enforce no-network",
      );
    }
    if (!sandboxMode) return;
    if (sandboxMode === "read-only") {
      if (task.required_filesystem === "workspace_write") {
        throw new Error(
          "Task requires workspace_write but local sandbox is read-only",
        );
      }
      if (task.required_git === "branch_write") {
        throw new Error(
          "Task requires git branch_write but local sandbox is read-only",
        );
      }
    }
  }

  /**
   * Set the WsServer after construction (circular dependency resolution).
   * Orchestrator needs WsServer for remoteDispatch/sendToWorker,
   * but WsServer needs WorkerMessageHandler which may reference Orchestrator.
   */
  setWsServer(wsServer: WsServer): void {
    (this.deps as { wsServer?: WsServer }).wsServer = wsServer;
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
      const allTasks = await this.listAllTasks();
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
      retryAttempts: Object.fromEntries(this.retryManager.getRetryAttempts()),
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

    if (this.deps.workerRegistry) {
      snapshot.workers = this.deps.workerRegistry.getActiveWorkers();
    }
    if (this.deps.leaseManager) {
      const workers = this.deps.workerRegistry?.getActiveWorkers() ?? [];
      const allLeases: LeaseInfo[] = [];
      for (const worker of workers) {
        allLeases.push(...this.deps.leaseManager.getByWorker(worker.workerId));
      }
      snapshot.leases = allLeases;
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

      this.recordAudit({ taskId: task.id, action: "approve" });
      this.emitStatusChange(task.id, "pending_triage", "unclaimed");
    } else if (decision === "reject") {
      this.awaitingDecision.delete(taskId);

      this.recordAudit({ taskId, action: "reject" });
      this.emitStatusChange(taskId, "awaiting_decision", "cancelled");
    } else {
      // "hold" keeps the entry in awaitingDecision
      this.recordAudit({ taskId, action: "hold" });
    }
  }

  /**
   * Reassign a task: change its mode and reset to pending_triage.
   * Only works for unclaimed tasks.
   */
  async reassignTask(taskId: string, newMode: TaskMode): Promise<void> {
    const allTasks = await this.listAllTasks();
    const task = allTasks.find((t) => t.id === taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const filePath = `${this.deps.tasksDir}/task-${taskId}.md`;
    await this.deps.taskManager.reassignTask(filePath, newMode);

    this.emitStatusChange(taskId, task.state, "pending_triage");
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
    await this.reconciliationEngine.reconcile();

    // Step 2: Validate config (skip dispatch on failure)
    if (!validateConfigPure(this.deps.config).valid) {
      return;
    }

    // Step 3: Process pending triage (project-specific)
    await this.processPendingTriage();

    // Step 4-6: Fetch, sort, dispatch
    const candidates = await this.fetchCandidates();
    const sorted = sortForDispatchPure(candidates);
    await this.dispatch(sorted);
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
   * Release all claims and tracking for a task.
   * SPEC §8.4: cleanup when task is no longer eligible.
   */
  private releaseClaim(taskId: string): void {
    this.claimed.delete(taskId);
    this.running.delete(taskId);
    this.retryManager.clearRetry(taskId);
    this.completed.add(taskId);

    // Release lock if TaskLock is available
    this.deps.taskLock?.release(taskId, this.lockHolder);
  }

  /**
   * Release only the claim and lock for a task (no running/retry/completed changes).
   * Used in remoteDispatch when a task was claimed but never added to running.
   */
  private releaseClaimOnly(taskId: string): void {
    this.claimed.delete(taskId);
    this.deps.taskLock?.release(taskId, this.lockHolder);
  }

  /**
   * List all tasks from the configured tasks directory.
   */
  private listAllTasks(): Promise<TaskMarkdown[]> {
    return this.deps.taskManager.listTasks(this.deps.tasksDir);
  }

  /**
   * Fetch unclaimed tasks from the tasks directory.
   */
  private async fetchCandidates(): Promise<TaskMarkdown[]> {
    try {
      const allTasks = await this.listAllTasks();
      const taskMap = new Map(allTasks.map((t) => [t.id, t]));
      const getTaskState = (taskId: string) => taskMap.get(taskId)?.state;
      const runningIds = new Set(this.running.keys());

      return fetchCandidatesPure(
        allTasks,
        this.claimed,
        runningIds,
        getTaskState,
      );
    } catch {
      return [];
    }
  }

  /**
   * Check if there is an available execution slot for a task.
   * SPEC §8.3: global limit + per-state limit.
   */
  private hasAvailableSlot(task: TaskMarkdown): boolean {
    return hasAvailableSlotPure(
      task,
      this.running.size,
      this.running.values(),
      this.deps.config.agent,
    );
  }

  /**
   * Dispatch tasks to agent runners via workerAttempt (local) or remoteDispatch (remote).
   * SPEC §8.3: check per-candidate slot availability.
   * Phase 3: host routing via resolveDispatchTarget.
   */
  private async dispatch(candidates: TaskMarkdown[]): Promise<void> {
    for (const task of candidates) {
      // Resolve dispatch target based on task.host
      const target = this.resolveTarget(task);

      if (target === null) {
        // No worker available for this host; leave task unclaimed
        continue;
      }

      if (target.type === "local") {
        if (!this.hasAvailableSlot(task)) {
          continue;
        }

        if (!this.acquireAndClaim(task)) {
          continue;
        }

        const attempt = this.retryManager.getHistoryCount(task.id) ?? null;
        // Fire and forget
        this.workerAttempt(task, attempt).catch(() => {});
      } else {
        // target.type === "remote"
        const workerId = target.workerId;
        if (!workerId) continue; // defensive: should not happen for remote targets

        if (!this.hasRemoteSlot(workerId)) {
          continue; // Worker at capacity, try next candidate
        }

        if (!this.acquireAndClaim(task)) {
          continue;
        }

        // Fire and forget
        this.remoteDispatch(task, workerId).catch(() => {});
      }
    }
  }

  /**
   * Try to acquire the task lock, mark the task as claimed, and emit a claimed event.
   * Returns true if the task was successfully claimed, false if the lock could not be acquired.
   */
  private acquireAndClaim(task: TaskMarkdown): boolean {
    if (this.deps.taskLock) {
      const acquired = this.deps.taskLock.acquire(
        task.id,
        this.lockHolder,
        this.lockTtlMs,
      );
      if (!acquired) {
        return false;
      }
    }

    this.claimed.add(task.id);
    this.emitStatusChange(task.id, "unclaimed", "claimed");

    return true;
  }

  /**
   * Resolve the dispatch target for a task.
   * When no WorkerRegistry is injected, all tasks dispatch locally (backward compatible).
   *
   * If a task has an execution profile with preferredTarget set,
   * and the task's host field is not explicitly set, the profile's
   * preferred target is used as a hint.
   */
  private resolveTarget(task: TaskMarkdown): DispatchTarget | null {
    if (!this.deps.workerRegistry) {
      return { type: "local" }; // no registry = always local
    }

    // If task.host is not explicitly set, check for profile preferredTarget
    if (task.host === "" && this.deps.executionProfiles?.length) {
      const profile = resolveExecutionProfile(
        task,
        this.deps.executionProfiles,
        this.deps.defaultExecutionProfileId,
      );
      if (profile?.preferredTarget === "remote") {
        // Create a synthetic task with host="remote" to trigger remote dispatch
        const taskWithRemoteHost = { ...task, host: "remote" };
        return resolveDispatchTarget(
          taskWithRemoteHost,
          this.localHostname,
          this.deps.workerRegistry,
        );
      }
      if (profile?.preferredTarget === "local") {
        return { type: "local" };
      }
      // "auto" or undefined: fall through to default behavior
    }

    return resolveDispatchTarget(
      task,
      this.localHostname,
      this.deps.workerRegistry,
    );
  }

  /**
   * Resolve the AgentRunner for a specific task.
   * When an execution profile is configured for the task, creates a
   * profile-specific runner. Otherwise falls back to the global runner.
   */
  private resolveAgentRunnerForTask(task: TaskMarkdown): AgentRunner {
    if (!this.deps.executionProfiles?.length || !this.deps.agentRunnerConfig) {
      return this.deps.agentRunner;
    }

    const profile = resolveExecutionProfile(
      task,
      this.deps.executionProfiles,
      this.deps.defaultExecutionProfileId,
    );

    if (!profile) {
      return this.deps.agentRunner;
    }

    return createAgentRunnerFromProfile(profile, this.deps.agentRunnerConfig);
  }

  /**
   * Check if a remote worker has capacity for another task.
   * Compares current lease count against the worker's maxConcurrent setting.
   */
  private hasRemoteSlot(workerId: string): boolean {
    if (!this.deps.workerRegistry || !this.deps.leaseManager) return false;
    const worker = this.deps.workerRegistry.getWorker(workerId);
    if (!worker) return false;
    const currentLeases = this.deps.leaseManager.getByWorker(workerId);
    return currentLeases.length < worker.maxConcurrent;
  }

  /**
   * Dispatch a task to a remote worker via WebSocket.
   * Issues a lease, builds the prompt, and sends a task-assign message.
   * Falls back to local execution if remote infrastructure is missing.
   */
  private async remoteDispatch(
    task: TaskMarkdown,
    workerId: string,
  ): Promise<void> {
    if (!this.deps.leaseManager || !this.deps.wsServer) {
      // Fallback to local if infra missing
      const attempt = this.retryManager.getHistoryCount(task.id) ?? null;
      this.workerAttempt(task, attempt).catch(() => {});
      return;
    }

    try {
      // 1. Issue lease
      const lease = this.deps.leaseManager.issue(task.id, workerId);

      // 2. Build prompt (reuse existing promptBuilder if available)
      const prompt = (await this.buildPrompt(task)) || task.source_line;

      // 3. Send task-assign to worker
      const sent = this.deps.wsServer.sendToWorker(workerId, {
        type: "task-assign",
        task,
        leaseToken: lease.leaseToken,
        leaseTtlMs: lease.ttlMs,
        prompt,
        agentRunner: task.agent || "claude-code",
      });

      if (!sent) {
        // Worker disconnected between selection and send
        this.deps.leaseManager.revoke(lease.leaseToken);
        this.releaseClaimOnly(task.id);
        return;
      }

      // 4. Track as remotely dispatched
      // We don't add to this.running since there's no local session.
      // The task stays in claimed set until worker reports completion.
    } catch {
      // Cleanup on error
      this.releaseClaimOnly(task.id);
    }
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

    // Resolve the runner for this task (profile-aware or global fallback)
    const taskRunner = this.resolveAgentRunnerForTask(task);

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
      const packetRuntime = await readPacketTaskRuntimeHints({
        tasksDir: this.deps.tasksDir,
        task,
      }).catch(() => null);
      const effectiveSandboxMode = this.narrowSandboxMode(
        this.deps.config.codex?.thread_sandbox as
          | "workspace-write"
          | "read-only"
          | "full-access"
          | undefined,
        packetRuntime?.filesystem,
      );
      this.assertLocalSandboxSupportsTask(task, effectiveSandboxMode);

      // Create PermissionGuard from packet runtime hints for physical enforcement
      if (packetRuntime) {
        const permissions = {
          filesystem: packetRuntime.filesystem ?? "workspace_write",
          network: packetRuntime.network ?? "normal",
          git: packetRuntime.git ?? "branch_write",
          externalComms: packetRuntime.externalComms ?? "forbidden",
        } as const;
        const toolsConfig = {
          allow: packetRuntime.allowedTools ?? [],
        };
        const guard = new PermissionGuard(permissions, toolsConfig);

        // Log permission constraints for observability
        this.emitEvent({
          type: "agent-log-stream",
          taskId: task.id,
          sessionId: "",
          message: `PermissionGuard created: network=${permissions.network}, git=${permissions.git}, tools=[${toolsConfig.allow.join(", ")}]`,
          timestamp: new Date().toISOString(),
        });

        // Filter tools registered with PromptBuilder if available
        if (this.deps.promptBuilder) {
          const registeredTools = this.deps.promptBuilder.getTools?.() ?? [];
          const filtered = guard.filterTools(registeredTools);
          if (filtered.length < registeredTools.length) {
            this.emitEvent({
              type: "agent-log-stream",
              taskId: task.id,
              sessionId: "",
              message: `PermissionGuard filtered tools: ${registeredTools.length} -> ${filtered.length}`,
              timestamp: new Date().toISOString(),
            });
          }
        }
      }

      // Phase 3: launching_agent_process
      runAttempt.phase = "launching_agent_process";
      session = await taskRunner.initialize(workspacePath, task, {
        readTimeoutMs: this.deps.config.codex?.read_timeout_ms,
        approvalPolicy: this.deps.config.codex?.approval_policy as
          | "never"
          | "on-failure"
          | "on-request"
          | undefined,
        sandboxMode: effectiveSandboxMode,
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

      this.emitStatusChange(task.id, "claimed", "running");
      this.recordAudit({ taskId: task.id, action: "dispatch" });

      // Phase 5: streaming_turn (multi-turn loop)
      runAttempt.phase = "streaming_turn";
      const maxTurns = this.deps.config.agent.max_turns ?? 20;

      for (let turn = 0; turn < maxTurns; turn++) {
        const turnPrompt =
          turn === 0 ? prompt : "Continue working on the task.";

        liveSession.turnCount = turn + 1;

        await this.consumeAgentEvents(task.id, session, turnPrompt, taskRunner);

        // Check if task is still active after turn
        const status = await taskRunner.getStatus(session);
        if (status !== "running") break;

        // Check if task state changed externally
        try {
          const allTasks = await this.listAllTasks();
          const currentTask = allTasks.find((t) => t.id === task.id);
          if (
            !currentTask ||
            !this.deps.config.tracker.active_states.includes(currentTask.state)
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
      this.recordAudit({ taskId: task.id, action: "complete" });
    } catch (error) {
      runAttempt.phase = mapErrorToPhasePure(error);
      runAttempt.error = error instanceof Error ? error.message : String(error);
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
        const usage = await taskRunner.getTokenUsage(session);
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
    const packetRuntime = await readPacketTaskRuntimeHints({
      tasksDir: this.deps.tasksDir,
      task,
    }).catch(() => null);

    if (!this.deps.promptBuilder) {
      return packetRuntime
        ? `${task.source_line}\n\n${buildPacketPolicySummary(packetRuntime)}`
        : task.source_line;
    }
    const attempt = this.retryManager.getHistoryCount(task.id) ?? 0;
    // Use a simple default template; in production this would come from WorkflowDefinition
    const template =
      "Task: {{ task.source_line }}\nPriority: {{ task.priority }}{% if attempt %}\nAttempt: {{ attempt }}{% endif %}{% if memory %}\nMemory:\n{{ memory }}{% endif %}{% if available_tools.size > 0 %}\nTools: {{ available_tools | join: ', ' }}{% endif %}";
    const prompt = await this.deps.promptBuilder.build(
      task,
      template,
      attempt || undefined,
      {
        availableTools: packetRuntime?.allowedTools,
      },
    );
    return packetRuntime
      ? `${prompt}\n\n${buildPacketPolicySummary(packetRuntime)}`
      : prompt;
  }

  /**
   * Consume agent events from an async iterator.
   * SPEC §10.6: wraps agent execution with turn_timeout_ms.
   * SPEC §4.1.6: updates LiveSession on each event.
   *
   * @param runner - The AgentRunner to use (may be profile-specific or global)
   */
  private async consumeAgentEvents(
    taskId: string,
    session: AgentSession,
    prompt: string,
    runner?: AgentRunner,
  ): Promise<void> {
    const turnTimeoutMs = this.deps.config.codex?.turn_timeout_ms ?? 3600000;
    const effectiveRunner = runner ?? this.deps.agentRunner;

    const runAgent = async () => {
      const iterator = effectiveRunner.run(session, prompt);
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
   * Emit a task-status-update event with consistent shape.
   */
  private emitStatusChange(
    taskId: string,
    oldState: TaskState,
    newState: TaskState,
  ): void {
    this.emitEvent({
      type: "task-status-update",
      taskId,
      oldState,
      newState,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Emit a server event to all listeners.
   */
  private emitEvent(event: ServerEvent): void {
    this.emit("event", event);
  }

  /**
   * Record an entry in the audit log (if configured).
   */
  recordAudit(
    entry: Omit<AuditLogEntry, "id" | "timestamp">,
  ): void {
    if (!this.deps.auditLogStore) return;
    this.deps.auditLogStore.append({
      ...entry,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Get the audit log store (for API access).
   */
  getAuditLogStore(): AuditLogStore | undefined {
    return this.deps.auditLogStore;
  }
}
