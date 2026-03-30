import { EventEmitter } from "node:events";
import type {
  WorkerConfig,
  WorkerMessage,
  WorkerRegistered,
} from "@symphony/shared";
import { orchestratorMessageSchema } from "@symphony/shared";
import WebSocket from "ws";
import { safeParseJson } from "./safe-parse-json.js";
import { WorkerTaskExecutor } from "./worker-task-executor.js";

export interface WorkerClientConfig {
  serverUrl: string;
  hostname: string;
  capabilities: string[];
  maxConcurrent: number;
  agentRunner: import("@symphony/shared").AgentRunner;
  workspaceRoot: string;
  heartbeatIntervalMs?: number;
}

/**
 * Worker Client that connects to an Orchestrator via WebSocket.
 *
 * Runs on a remote machine (e.g., MacBook), registers itself with the server,
 * receives task assignments, executes them using a local AgentRunner,
 * and reports results back.
 *
 * Connection management lives here; task lifecycle is delegated to
 * WorkerTaskExecutor.
 */
export class WorkerClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private workerId: string | null = null;
  private readonly config: WorkerClientConfig;
  private serverConfig: WorkerConfig | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly taskExecutor: WorkerTaskExecutor;
  private reconnectAttempt = 0;
  private shouldReconnect = true;

  constructor(config: WorkerClientConfig) {
    super();
    this.config = config;
    this.taskExecutor = new WorkerTaskExecutor({
      agentRunner: config.agentRunner,
      workspaceRoot: config.workspaceRoot,
      maxConcurrent: config.maxConcurrent,
      send: (msg) => this.send(msg),
    });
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

    await this.taskExecutor.cancelAll();

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.emit("disconnected");
  }

  getRunningTaskCount(): number {
    return this.taskExecutor.size;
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
    const msg = safeParseJson(data, orchestratorMessageSchema);
    if (!msg) return;
    switch (msg.type) {
      case "worker-registered":
        this.onWorkerRegistered(msg);
        break;
      case "task-assign":
        this.taskExecutor
          .handleAssign(msg)
          .catch((e) => this.emit("error", e));
        break;
      case "task-cancel":
        this.taskExecutor
          .handleCancel(msg)
          .catch((e) => this.emit("error", e));
        break;
      case "lease-revoked":
        this.taskExecutor.handleLeaseRevoked(msg);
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
      leaseTokens: this.taskExecutor.getLeaseTokens(),
      runningTaskIds: this.taskExecutor.getRunningTaskIds(),
    });
  }

  // ---- Utility ----

  private send(message: WorkerMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }
}
