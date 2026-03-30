import { EventEmitter } from "node:events";
import { mkdir } from "node:fs/promises";
import type {
  AgentRunner,
  AgentSession,
  LeaseRevoked,
  TaskAssign,
  TaskCancel,
  WorkerConfig,
  WorkerMessage,
  WorkerRegistered,
} from "@symphony/shared";
import { orchestratorMessageSchema } from "@symphony/shared";
import WebSocket from "ws";

export interface WorkerClientConfig {
  serverUrl: string;
  hostname: string;
  capabilities: string[];
  maxConcurrent: number;
  agentRunner: AgentRunner;
  workspaceRoot: string;
  heartbeatIntervalMs?: number;
}

interface RunningTaskEntry {
  leaseToken: string;
  taskId: string;
  session: AgentSession;
}

/**
 * Worker Client that connects to an Orchestrator via WebSocket.
 *
 * Runs on a remote machine (e.g., MacBook), registers itself with the server,
 * receives task assignments, executes them using a local AgentRunner,
 * and reports results back.
 */
export class WorkerClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private workerId: string | null = null;
  private readonly config: WorkerClientConfig;
  private serverConfig: WorkerConfig | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly runningTasks: Map<string, RunningTaskEntry> = new Map();
  private reconnectAttempt = 0;
  private shouldReconnect = true;

  constructor(config: WorkerClientConfig) {
    super();
    this.config = config;
  }

  // ---- Public API ----

  async connect(): Promise<void> {
    this.shouldReconnect = true;
    this.reconnectAttempt = 0;
    return new Promise<void>((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.config.serverUrl);
        this.ws.on("open", () => {
          this.handleOpen();
          resolve();
        });
        this.ws.on("message", (data) => this.handleMessage(String(data)));
        this.ws.on("close", () => this.handleClose());
        this.ws.on("error", (err) => {
          this.handleError(err);
          reject(err);
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  async disconnect(): Promise<void> {
    this.shouldReconnect = false;
    this.stopHeartbeat();

    // Cancel all running tasks
    const cancelPromises = [...this.runningTasks.values()].map((entry) =>
      this.config.agentRunner.cancel(entry.session).catch(() => {}),
    );
    await Promise.all(cancelPromises);
    this.runningTasks.clear();

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.emit("disconnected");
  }

  getRunningTaskCount(): number {
    return this.runningTasks.size;
  }

  getWorkerId(): string | null {
    return this.workerId;
  }

  // ---- Connection management ----

  private setupWebSocket(): void {
    if (!this.ws) return;
    this.ws.on("open", () => this.handleOpen());
    this.ws.on("message", (data) => this.handleMessage(String(data)));
    this.ws.on("close", () => this.handleClose());
    this.ws.on("error", () => {}); // Suppress error on reconnect attempt
  }

  private handleOpen(): void {
    this.reconnectAttempt = 0;
    this.send({
      type: "worker-register",
      hostname: this.config.hostname,
      capabilities: this.config.capabilities,
      maxConcurrent: this.config.maxConcurrent,
    });
    this.emit("connected");
  }

  private handleMessage(data: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    const result = orchestratorMessageSchema.safeParse(parsed);
    if (!result.success) return;

    const msg = result.data;
    switch (msg.type) {
      case "worker-registered":
        this.onWorkerRegistered(msg);
        break;
      case "task-assign":
        this.onTaskAssign(msg).catch((e) => this.emit("error", e));
        break;
      case "task-cancel":
        this.onTaskCancel(msg).catch((e) => this.emit("error", e));
        break;
      case "lease-revoked":
        this.onLeaseRevoked(msg);
        break;
    }
  }

  private handleClose(): void {
    this.stopHeartbeat();
    this.workerId = null;
    this.emit("disconnected");
    if (this.shouldReconnect) {
      this.attemptReconnect();
    }
  }

  private handleError(error: Error): void {
    this.emit("error", error);
  }

  private attemptReconnect(): void {
    const maxDelay = 30_000;
    const delay = Math.min(1000 * 2 ** this.reconnectAttempt, maxDelay);
    this.reconnectAttempt++;

    setTimeout(() => {
      if (!this.shouldReconnect) return;
      this.emit("reconnecting", {
        attempt: this.reconnectAttempt,
        delay,
      });
      try {
        this.ws = new WebSocket(this.config.serverUrl);
        this.setupWebSocket();
      } catch {
        // Will retry on next close event
      }
    }, delay);
  }

  // ---- Message handlers ----

  private onWorkerRegistered(msg: WorkerRegistered): void {
    this.workerId = msg.workerId;
    this.serverConfig = msg.config;
    this.startHeartbeat();
    this.emit("registered", { workerId: this.workerId });
  }

  private async onTaskAssign(msg: TaskAssign): Promise<void> {
    if (this.runningTasks.size >= this.config.maxConcurrent) {
      // At capacity, report failure
      this.send({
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
      this.send({
        type: "worker-task-failed",
        leaseToken: msg.leaseToken,
        taskId: msg.task.id,
        error: error instanceof Error ? error.message : String(error),
        phase: "failed",
      });
    });
  }

  private async onTaskCancel(msg: TaskCancel): Promise<void> {
    const running = this.runningTasks.get(msg.taskId);
    if (running) {
      await this.config.agentRunner.cancel(running.session);
      this.runningTasks.delete(msg.taskId);
    }
  }

  private onLeaseRevoked(msg: LeaseRevoked): void {
    // Find and cancel the task with this lease
    for (const [taskId, entry] of this.runningTasks) {
      if (entry.leaseToken === msg.leaseToken) {
        this.config.agentRunner.cancel(entry.session).catch(() => {});
        this.runningTasks.delete(taskId);
        break;
      }
    }
  }

  // ---- Task execution ----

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
          this.send({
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
      this.send({
        type: "worker-task-complete",
        leaseToken,
        taskId: task.id,
        result: "succeeded",
        tokenUsage,
      });
    } catch (error) {
      // Report failure
      this.send({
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

  // ---- Heartbeat ----

  private startHeartbeat(): void {
    this.stopHeartbeat();
    const interval =
      this.config.heartbeatIntervalMs ??
      this.serverConfig?.heartbeatIntervalMs ??
      30_000;
    this.heartbeatTimer = setInterval(() => this.sendHeartbeat(), interval);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private sendHeartbeat(): void {
    if (!this.workerId) return;
    this.send({
      type: "worker-heartbeat",
      workerId: this.workerId,
      leaseTokens: [...this.runningTasks.values()].map((t) => t.leaseToken),
      runningTaskIds: [...this.runningTasks.keys()],
    });
  }

  // ---- Utility ----

  private send(message: WorkerMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }
}
