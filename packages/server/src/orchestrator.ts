import { EventEmitter } from "node:events";
import type {
  AgentRunner,
  AgentSession,
  InboxEntry,
  MemoryStore,
  RetryEntry,
  RunningEntry,
  RuntimeSnapshot,
  ServerEvent,
  SubAgentTask,
  TaskMarkdown,
  TokenUsage,
  TriageResult,
  WorkflowConfig,
} from "@symphony/shared";
import type { AmbientMonitor } from "./ambient-monitor.js";
import { createMemoryTools, createSubAgentTools } from "./built-in-tools.js";
import type { ContextCompressor } from "./context-compressor.js";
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
    // Process pending triage items
    this.processPendingTriage().catch(() => {});

    this.intervalId = setInterval(() => {
      this.tick().catch(() => {});
    }, this.deps.config.polling.interval_ms);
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
   * One polling cycle.
   */
  private async tick(): Promise<void> {
    await this.processPendingTriage();
    await this.reconcile();
    const candidates = await this.fetchCandidates();
    const sorted = this.sortForDispatch(candidates);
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
   * Reconcile running tasks: check status, clean up terminal states.
   */
  private async reconcile(): Promise<void> {
    for (const [taskId, entry] of this.running) {
      const status = await this.deps.agentRunner.getStatus(entry.session);

      if (status === "completed") {
        this.running.delete(taskId);
        this.claimed.delete(taskId);

        // Clean up sub-agents for this parent task
        this.deps.subAgentManager?.cleanup(taskId);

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
      } else if (status === "failed") {
        this.running.delete(taskId);
        this.claimed.delete(taskId);

        // Clean up sub-agents for this parent task
        this.deps.subAgentManager?.cleanup(taskId);

        const previousAttempt = this.retryHistory.get(taskId) ?? 0;
        const attempt = previousAttempt + 1;
        const delay = Math.min(
          10000 * 2 ** (attempt - 1),
          this.deps.config.agent.max_retry_backoff_ms,
        );
        const dueAt = new Date(Date.now() + delay).toISOString();

        this.retryHistory.set(taskId, attempt);
        this.retryAttempts.set(taskId, {
          taskId,
          attempt,
          dueAt,
          error: "Agent execution failed",
        });

        this.emitEvent({
          type: "task-status-update",
          taskId,
          oldState: "running",
          newState: "retry_queued",
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Check retry queue for items that are due
    const now = Date.now();
    for (const [taskId, retryEntry] of this.retryAttempts) {
      if (new Date(retryEntry.dueAt).getTime() <= now) {
        this.retryAttempts.delete(taskId);
        // Task will be picked up in fetchCandidates as unclaimed
      }
    }
  }

  /**
   * Fetch unclaimed tasks from the tasks directory.
   */
  private async fetchCandidates(): Promise<TaskMarkdown[]> {
    try {
      const allTasks = await this.deps.taskManager.listTasks(
        this.deps.tasksDir,
      );
      return allTasks.filter(
        (t) =>
          t.state === "unclaimed" &&
          !this.claimed.has(t.id) &&
          !this.running.has(t.id),
      );
    } catch {
      return [];
    }
  }

  /**
   * Sort candidates by priority (desc) then created_at (asc).
   */
  private sortForDispatch(candidates: TaskMarkdown[]): TaskMarkdown[] {
    return [...candidates].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.created_at.localeCompare(b.created_at);
    });
  }

  /**
   * Dispatch tasks to agent runners up to available slot count.
   */
  private async dispatch(candidates: TaskMarkdown[]): Promise<void> {
    const available =
      this.deps.config.agent.max_concurrent_agents - this.running.size;

    for (let i = 0; i < Math.min(available, candidates.length); i++) {
      const task = candidates[i];
      this.claimed.add(task.id);

      this.emitEvent({
        type: "task-status-update",
        taskId: task.id,
        oldState: "unclaimed",
        newState: "claimed",
        timestamp: new Date().toISOString(),
      });

      try {
        const { path: workspacePath } =
          await this.deps.workspaceManager.createWorkspace(task);

        const session = await this.deps.agentRunner.initialize(
          workspacePath,
          task,
        );

        this.running.set(task.id, {
          task,
          session,
          startedAt: new Date().toISOString(),
        });

        this.emitEvent({
          type: "task-status-update",
          taskId: task.id,
          oldState: "claimed",
          newState: "running",
          timestamp: new Date().toISOString(),
        });

        // Build prompt using PromptBuilder if available
        const prompt = await this.buildPrompt(task);

        // Start consuming the agent's event stream (fire and forget)
        this.consumeAgentEvents(task.id, session, prompt).catch(() => {});
      } catch {
        this.claimed.delete(task.id);
        this.emitEvent({
          type: "escalation",
          taskId: task.id,
          reason: "Failed to initialize agent",
          severity: "warning",
          timestamp: new Date().toISOString(),
        });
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
   */
  private async consumeAgentEvents(
    taskId: string,
    session: AgentSession,
    prompt: string,
  ): Promise<void> {
    const iterator = this.deps.agentRunner.run(session, prompt);
    for await (const event of iterator) {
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
  }

  /**
   * Emit a server event to all listeners.
   */
  private emitEvent(event: ServerEvent): void {
    this.emit("event", event);
  }
}
