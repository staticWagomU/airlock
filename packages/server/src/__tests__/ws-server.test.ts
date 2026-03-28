import { createServer } from "node:http";
import type { ServerEvent } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { WsServer } from "../ws-server.js";

describe("WsServer", () => {
  let wsServer: WsServer;
  let httpServer: ReturnType<typeof createServer>;
  let port: number;

  beforeEach(async () => {
    wsServer = new WsServer({ heartbeatIntervalMs: 100 });
    httpServer = createServer();

    httpServer.on("upgrade", (request, socket, head) => {
      wsServer.handleUpgrade(request, socket, head);
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const addr = httpServer.address();
        if (addr && typeof addr === "object") {
          port = addr.port;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    wsServer.close();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  it("should accept WebSocket connections", async () => {
    const ws = new WebSocket(`ws://localhost:${port}`);

    await new Promise<void>((resolve, reject) => {
      ws.on("open", () => resolve());
      ws.on("error", reject);
    });

    expect(wsServer.getConnectionCount()).toBe(1);
    ws.close();

    // Wait for close to propagate
    await new Promise((r) => setTimeout(r, 100));
  });

  it("should broadcast events to connected clients", async () => {
    const ws = new WebSocket(`ws://localhost:${port}`);

    await new Promise<void>((resolve, reject) => {
      ws.on("open", () => resolve());
      ws.on("error", reject);
    });

    const received: ServerEvent[] = [];
    ws.on("message", (data) => {
      received.push(JSON.parse(data.toString()));
    });

    const event: ServerEvent = {
      type: "task-status-update",
      taskId: "task-001",
      oldState: "unclaimed",
      newState: "claimed",
      timestamp: new Date().toISOString(),
    };

    wsServer.broadcast(event);

    await new Promise((r) => setTimeout(r, 100));

    expect(received).toHaveLength(1);
    expect(received[0].type).toBe("task-status-update");
    if (received[0].type === "task-status-update") {
      expect(received[0].taskId).toBe("task-001");
    }

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("should broadcast to multiple clients", async () => {
    const ws1 = new WebSocket(`ws://localhost:${port}`);
    const ws2 = new WebSocket(`ws://localhost:${port}`);

    await Promise.all([
      new Promise<void>((resolve) => ws1.on("open", resolve)),
      new Promise<void>((resolve) => ws2.on("open", resolve)),
    ]);

    expect(wsServer.getConnectionCount()).toBe(2);

    const received1: ServerEvent[] = [];
    const received2: ServerEvent[] = [];
    ws1.on("message", (data) => received1.push(JSON.parse(data.toString())));
    ws2.on("message", (data) => received2.push(JSON.parse(data.toString())));

    const event: ServerEvent = {
      type: "heartbeat-summary",
      runningCount: 1,
      pendingTriageCount: 0,
      awaitingDecisionCount: 2,
      retryQueueCount: 0,
      tokenTotals: { input: 0, output: 0, total: 0 },
      runningSessions: [],
      timestamp: new Date().toISOString(),
    };

    wsServer.broadcast(event);

    await new Promise((r) => setTimeout(r, 100));

    expect(received1).toHaveLength(1);
    expect(received2).toHaveLength(1);

    ws1.close();
    ws2.close();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("should send heartbeat events at configured interval", async () => {
    const ws = new WebSocket(`ws://localhost:${port}`);

    await new Promise<void>((resolve) => ws.on("open", resolve));

    const received: ServerEvent[] = [];
    ws.on("message", (data) => {
      received.push(JSON.parse(data.toString()));
    });

    wsServer.startHeartbeat(() => ({
      runningCount: 3,
      pendingTriageCount: 1,
      awaitingDecisionCount: 0,
      retryQueueCount: 0,
      tokenTotals: { input: 0, output: 0, total: 0 },
      runningSessions: [],
    }));

    // Wait for at least one heartbeat interval (100ms configured)
    await new Promise((r) => setTimeout(r, 250));

    const heartbeats = received.filter((e) => e.type === "heartbeat-summary");
    expect(heartbeats.length).toBeGreaterThanOrEqual(1);

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("should return 0 connections after close", () => {
    wsServer.close();
    expect(wsServer.getConnectionCount()).toBe(0);
  });
});
