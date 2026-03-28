import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { ServerEvent } from "@symphony/shared";
import { WebSocket, WebSocketServer } from "ws";

/**
 * WebSocket server that broadcasts ServerEvents to connected clients.
 */
export class WsServer {
  private wss: WebSocketServer;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private readonly heartbeatIntervalMs: number;

  constructor(options?: { heartbeatIntervalMs?: number }) {
    this.heartbeatIntervalMs = options?.heartbeatIntervalMs ?? 30000;
    this.wss = new WebSocketServer({ noServer: true });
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
   * Get the number of connected clients.
   */
  getConnectionCount(): number {
    return this.wss.clients.size;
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
  }
}
