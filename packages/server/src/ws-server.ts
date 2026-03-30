import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type {
  OrchestratorMessage,
  ServerEvent,
  WorkerConfig,
} from "@symphony/shared";
import { workerMessageSchema } from "@symphony/shared";
import { WebSocket, WebSocketServer } from "ws";
import type { LeaseManager } from "./lease-manager.js";
import type { WorkerMessageHandler } from "./worker-message-handler.js";
import type { WorkerRegistry } from "./worker-registry.js";

interface WsServerOptions {
  heartbeatIntervalMs?: number;
  // Worker support (all optional for backward compatibility)
  workerRegistry?: WorkerRegistry;
  leaseManager?: LeaseManager;
  messageHandler?: WorkerMessageHandler;
  workerConfig?: WorkerConfig;
}

/** Timeout for waiting for the first message from a new connection (ms). */
const FIRST_MESSAGE_TIMEOUT_MS = 5000;

/**
 * WebSocket server that broadcasts ServerEvents to connected clients
 * and manages worker connections.
 */
export class WsServer {
  private wss: WebSocketServer;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private readonly heartbeatIntervalMs: number;

  // Worker dependencies (optional for backward compatibility)
  private readonly workerRegistry: WorkerRegistry | undefined;
  private readonly leaseManager: LeaseManager | undefined;
  private readonly messageHandler: WorkerMessageHandler | undefined;
  private readonly workerConfig: WorkerConfig | undefined;

  // Worker connection management
  private workerConnections = new Map<string, WebSocket>(); // workerId -> ws
  private wsToWorkerId = new Map<WebSocket, string>(); // ws -> workerId (reverse lookup)

  constructor(options?: WsServerOptions) {
    this.heartbeatIntervalMs = options?.heartbeatIntervalMs ?? 30000;
    this.workerRegistry = options?.workerRegistry;
    this.leaseManager = options?.leaseManager;
    this.messageHandler = options?.messageHandler;
    this.workerConfig = options?.workerConfig;
    this.wss = new WebSocketServer({ noServer: true });

    this.wss.on("connection", (ws: WebSocket) => {
      this.handleConnection(ws);
    });
  }

  /**
   * Handle an HTTP upgrade request to establish a WebSocket connection.
   */
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.wss.emit("connection", ws, request);
    });
  }

  /**
   * Handle a new WebSocket connection.
   * Waits for the first message to determine if this is a worker or a UI client.
   */
  private handleConnection(ws: WebSocket): void {
    let firstMessageHandled = false;

    const timeout = setTimeout(() => {
      if (!firstMessageHandled) {
        firstMessageHandled = true;
        // Timeout expired without receiving a message — treat as UI client.
        // No special setup needed; the connection already receives broadcasts via wss.clients.
      }
    }, FIRST_MESSAGE_TIMEOUT_MS);

    const onFirstMessage = (data: Buffer | string): void => {
      if (firstMessageHandled) return;
      firstMessageHandled = true;
      clearTimeout(timeout);

      // Remove this one-shot listener; further messages are handled differently.
      ws.removeListener("message", onFirstMessage);

      let parsed: unknown;
      try {
        parsed = JSON.parse(typeof data === "string" ? data : data.toString());
      } catch {
        // Invalid JSON — treat as UI client, ignore the message.
        return;
      }

      const result = workerMessageSchema.safeParse(parsed);
      if (!result.success) {
        // Not a valid WorkerMessage — treat as UI client.
        return;
      }

      const message = result.data;
      if (message.type !== "worker-register") {
        // First message is not worker-register — treat as UI client.
        return;
      }

      // --- Worker registration ---
      if (!this.workerRegistry) {
        // WorkerRegistry not provided — ignore worker messages (backward compat).
        return;
      }

      const workerInfo = this.workerRegistry.register({
        hostname: message.hostname,
        capabilities: message.capabilities,
        maxConcurrent: message.maxConcurrent,
      });

      const workerId = workerInfo.workerId;
      this.workerConnections.set(workerId, ws);
      this.wsToWorkerId.set(ws, workerId);

      // Send worker-registered response
      const registeredMsg: OrchestratorMessage = {
        type: "worker-registered",
        workerId,
        config: this.workerConfig ?? {
          heartbeatIntervalMs: 30000,
          leaseTtlMs: 300000,
          leaseRenewalMarginMs: 60000,
        },
      };
      ws.send(JSON.stringify(registeredMsg));

      // Set up subsequent message handling for this worker
      ws.on("message", (msgData: Buffer | string) => {
        this.handleWorkerMessage(workerId, ws, msgData);
      });

      // Set up disconnect handler for this worker
      ws.on("close", () => {
        this.handleWorkerDisconnect(workerId, ws);
      });
    };

    ws.on("message", onFirstMessage);

    // Also attach a close handler for connections that disconnect before the first message
    ws.on("close", () => {
      if (!firstMessageHandled) {
        firstMessageHandled = true;
        clearTimeout(timeout);
        ws.removeListener("message", onFirstMessage);
      }
      // If the ws was registered as a worker, handleWorkerDisconnect is already set up above.
      // This handler only cleans up the timeout/listener for non-worker early disconnects.
    });
  }

  /**
   * Handle subsequent messages from a registered worker.
   */
  private handleWorkerMessage(
    workerId: string,
    ws: WebSocket,
    data: Buffer | string,
  ): void {
    if (!this.messageHandler) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(typeof data === "string" ? data : data.toString());
    } catch {
      return; // Invalid JSON — ignore.
    }

    const result = workerMessageSchema.safeParse(parsed);
    if (!result.success) return; // Invalid message — ignore.

    const response = this.messageHandler.handle(workerId, result.data);
    if (response && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(response));
    }
  }

  /**
   * Handle worker disconnection: clean up maps, deregister, and revoke leases.
   */
  private handleWorkerDisconnect(workerId: string, ws: WebSocket): void {
    this.workerConnections.delete(workerId);
    this.wsToWorkerId.delete(ws);

    if (this.workerRegistry) {
      this.workerRegistry.deregister(workerId);
    }

    if (this.leaseManager) {
      const leases = this.leaseManager.getByWorker(workerId);
      for (const lease of leases) {
        this.leaseManager.revoke(lease.leaseToken);
      }
    }
  }

  /**
   * Send a message to a specific worker by workerId.
   * Returns true if the message was sent, false if the worker is not connected or not open.
   */
  sendToWorker(workerId: string, message: OrchestratorMessage): boolean {
    const ws = this.workerConnections.get(workerId);
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(message));
    return true;
  }

  /**
   * Start the heartbeat interval.
   */
  startHeartbeat(
    getSnapshot: () => {
      runningCount: number;
      pendingTriageCount: number;
      awaitingDecisionCount: number;
      retryQueueCount: number;
      tokenTotals: { input: number; output: number; total: number };
      runningSessions: Array<{
        taskId: string;
        sessionId: string;
        status: "running" | "completed" | "failed";
        elapsedMs: number;
      }>;
      workerCount?: number;
      workers?: Array<{
        workerId: string;
        hostname: string;
        status: "active" | "draining" | "disconnected";
        runningCount: number;
        lastHeartbeatAt: string;
      }>;
    },
  ): void {
    this.heartbeatInterval = setInterval(() => {
      const snap = getSnapshot();
      const event: ServerEvent = {
        type: "heartbeat-summary",
        runningCount: snap.runningCount,
        pendingTriageCount: snap.pendingTriageCount,
        awaitingDecisionCount: snap.awaitingDecisionCount,
        retryQueueCount: snap.retryQueueCount,
        tokenTotals: snap.tokenTotals,
        runningSessions: snap.runningSessions,
        workerCount: snap.workerCount ?? 0,
        workers: snap.workers ?? [],
        timestamp: new Date().toISOString(),
      };
      this.broadcast(event);
    }, this.heartbeatIntervalMs);
  }

  /**
   * Broadcast a ServerEvent to all connected clients.
   */
  broadcast(event: ServerEvent): void {
    const message = JSON.stringify(event);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  /**
   * Get the number of connected clients (includes both UI clients and workers).
   */
  getConnectionCount(): number {
    return this.wss.clients.size;
  }

  /**
   * Get the number of connected workers.
   */
  getWorkerConnectionCount(): number {
    return this.workerConnections.size;
  }

  /**
   * Close the WebSocket server and stop heartbeat.
   */
  close(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    for (const client of this.wss.clients) {
      client.close();
    }
    this.wss.close();
    this.workerConnections.clear();
    this.wsToWorkerId.clear();
  }
}
