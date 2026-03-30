import { mkdir } from "node:fs/promises";
import type {
  AgentRunner,
  AgentSession,
  LeaseRevoked,
  TaskAssign,
  TaskCancel,
  WorkerMessage,
} from "@symphony/shared";

interface RunningTaskEntry {
  leaseToken: string;
  taskId: string;
  session: AgentSession;
}

export interface WorkerTaskExecutorConfig {
  agentRunner: AgentRunner;
  workspaceRoot: string;
  maxConcurrent: number;
  send: (message: WorkerMessage) => void;
}

/**
 * Manages task lifecycle for a worker: assignment, execution, cancellation.
 * Decoupled from the WebSocket connection layer — communicates results
 * via an injected `send` function.
 */
export class WorkerTaskExecutor {
  private readonly runningTasks: Map<string, RunningTaskEntry> = new Map();
  private readonly config: WorkerTaskExecutorConfig;

  constructor(config: WorkerTaskExecutorConfig) {
    this.config = config;
  }

  get size(): number {
    return this.runningTasks.size;
  }

  getLeaseTokens(): string[] {
    return [...this.runningTasks.values()].map((t) => t.leaseToken);
  }

  getRunningTaskIds(): string[] {
    return [...this.runningTasks.keys()];
  }

  async handleAssign(msg: TaskAssign): Promise<void> {
    if (this.runningTasks.size >= this.config.maxConcurrent) {
      this.config.send({
        type: "worker-task-failed",
        leaseToken: msg.leaseToken,
        taskId: msg.task.id,
        error: "Worker at capacity",
        phase: "launching_agent_process",
      });
      return;
    }
    // Fire and forget — errors are caught and reported
    this.executeTask(msg).catch((error) => {
      this.config.send({
        type: "worker-task-failed",
        leaseToken: msg.leaseToken,
        taskId: msg.task.id,
        error: error instanceof Error ? error.message : String(error),
        phase: "failed",
      });
    });
  }

  async handleCancel(msg: TaskCancel): Promise<void> {
    const running = this.runningTasks.get(msg.taskId);
    if (running) {
      await this.config.agentRunner.cancel(running.session);
      this.runningTasks.delete(msg.taskId);
    }
  }

  handleLeaseRevoked(msg: LeaseRevoked): void {
    for (const [taskId, entry] of this.runningTasks) {
      if (entry.leaseToken === msg.leaseToken) {
        this.config.agentRunner.cancel(entry.session).catch(() => {});
        this.runningTasks.delete(taskId);
        break;
      }
    }
  }

  async cancelAll(): Promise<void> {
    const cancelPromises = [...this.runningTasks.values()].map((entry) =>
      this.config.agentRunner.cancel(entry.session).catch(() => {}),
    );
    await Promise.all(cancelPromises);
    this.runningTasks.clear();
  }

  private async executeTask(msg: TaskAssign): Promise<void> {
    const { task, leaseToken, prompt } = msg;
    let session: AgentSession | null = null;

    try {
      // 1. Create workspace directory
      const workspacePath = `${this.config.workspaceRoot}/${task.repo || "default"}/task-${task.id}`;
      await mkdir(workspacePath, { recursive: true });

      // 2. Initialize agent
      session = await this.config.agentRunner.initialize(workspacePath, task);

      // Track the running task
      this.runningTasks.set(task.id, { leaseToken, taskId: task.id, session });

      // 3. Run agent and stream progress
      const events = this.config.agentRunner.run(session, prompt);
      for await (const event of events) {
        // Check if this task was cancelled/revoked
        if (!this.runningTasks.has(task.id)) break;

        if (event.type === "log") {
          this.config.send({
            type: "worker-task-progress",
            leaseToken,
            taskId: task.id,
            message: String(event.payload.message ?? ""),
          });
        }
      }

      // 4. Get final token usage
      const tokenUsage = await this.config.agentRunner.getTokenUsage(session);

      // 5. Report completion
      this.config.send({
        type: "worker-task-complete",
        leaseToken,
        taskId: task.id,
        result: "succeeded",
        tokenUsage,
      });
    } catch (error) {
      // Report failure
      this.config.send({
        type: "worker-task-failed",
        leaseToken,
        taskId: task.id,
        error: error instanceof Error ? error.message : String(error),
        phase: "failed",
      });
    } finally {
      // Cleanup
      if (session) {
        this.config.agentRunner.cleanup(session);
      }
      this.runningTasks.delete(task.id);
    }
  }
}
