import { createServer } from "node:http";
import type { OrchestratorMessage, ServerEvent } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { LeaseManager } from "../lease-manager.js";
import { WorkerMessageHandler } from "../worker-message-handler.js";
import { WorkerRegistry } from "../worker-registry.js";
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

describe("Worker protocol", () => {
  let wsServer: WsServer;
  let httpServer: ReturnType<typeof createServer>;
  let port: number;
  let workerRegistry: WorkerRegistry;
  let leaseManager: LeaseManager;
  let messageHandler: WorkerMessageHandler;

  const workerConfig = {
    heartbeatIntervalMs: 30000,
    leaseTtlMs: 300000,
    leaseRenewalMarginMs: 60000,
  };

  /** Helper: connect a WebSocket and wait for open */
  function connectWs(): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${port}`);
      ws.on("open", () => resolve(ws));
      ws.on("error", reject);
    });
  }

  /** Helper: wait for the next message on a WebSocket */
  function waitForMessage(ws: WebSocket): Promise<unknown> {
    return new Promise((resolve) => {
      ws.once("message", (data) => {
        resolve(JSON.parse(data.toString()));
      });
    });
  }

  /** Helper: register as a worker and return the worker-registered response + workerId */
  async function registerWorker(
    ws: WebSocket,
  ): Promise<{ workerId: string; config: typeof workerConfig }> {
    const msgPromise = waitForMessage(ws);
    ws.send(
      JSON.stringify({
        type: "worker-register",
        hostname: "macbook",
        capabilities: ["claude-code"],
        maxConcurrent: 2,
      }),
    );
    const response = (await msgPromise) as {
      type: string;
      workerId: string;
      config: typeof workerConfig;
    };
    return { workerId: response.workerId, config: response.config };
  }

  beforeEach(async () => {
    workerRegistry = new WorkerRegistry();
    leaseManager = new LeaseManager();
    messageHandler = new WorkerMessageHandler(
      workerRegistry,
      leaseManager,
      workerConfig,
    );

    wsServer = new WsServer({
      heartbeatIntervalMs: 100,
      workerRegistry,
      leaseManager,
      messageHandler,
      workerConfig,
    });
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

  it("worker-register → worker-registered round trip", async () => {
    const ws = await connectWs();

    const { workerId, config } = await registerWorker(ws);

    expect(typeof workerId).toBe("string");
    expect(workerId.length).toBeGreaterThan(0);
    expect(config).toEqual(workerConfig);
    expect(wsServer.getWorkerConnectionCount()).toBe(1);

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("cleanup on worker disconnect", async () => {
    const ws = await connectWs();
    await registerWorker(ws);
    expect(wsServer.getWorkerConnectionCount()).toBe(1);

    ws.close();
    // Wait for close to propagate
    await new Promise((r) => setTimeout(r, 200));

    expect(wsServer.getWorkerConnectionCount()).toBe(0);
  });

  it("non worker-register message is treated as UI client", async () => {
    const ws = await connectWs();

    // Send a message that is not worker-register
    ws.send(JSON.stringify({ type: "some-other-message" }));

    // Give time for the message to be processed
    await new Promise((r) => setTimeout(r, 100));

    expect(wsServer.getWorkerConnectionCount()).toBe(0);
    // But the connection itself should still be counted
    expect(wsServer.getConnectionCount()).toBe(1);

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("sendToWorker delivers message to a specific worker", async () => {
    const ws = await connectWs();
    const { workerId } = await registerWorker(ws);

    // Set up a listener for the next message on the worker ws
    const msgPromise = waitForMessage(ws);

    const cancelMsg: OrchestratorMessage = {
      type: "task-cancel",
      taskId: "task-123",
      leaseToken: "lease-abc",
      reason: "User cancelled",
    };

    const sent = wsServer.sendToWorker(workerId, cancelMsg);
    expect(sent).toBe(true);

    const received = await msgPromise;
    expect(received).toEqual(cancelMsg);

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  });

  it("backward compatibility without workerRegistry", async () => {
    // Create a WsServer without worker dependencies
    const plainWsServer = new WsServer({ heartbeatIntervalMs: 100 });
    const plainHttpServer = createServer();

    plainHttpServer.on("upgrade", (request, socket, head) => {
      plainWsServer.handleUpgrade(request, socket, head);
    });

    const plainPort = await new Promise<number>((resolve) => {
      plainHttpServer.listen(0, () => {
        const addr = plainHttpServer.address();
        if (addr && typeof addr === "object") {
          resolve(addr.port);
        }
      });
    });

    try {
      const ws = new WebSocket(`ws://localhost:${plainPort}`);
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

      plainWsServer.broadcast(event);
      await new Promise((r) => setTimeout(r, 100));

      expect(received).toHaveLength(1);
      expect(received[0].type).toBe("task-status-update");
      expect(plainWsServer.getWorkerConnectionCount()).toBe(0);

      ws.close();
      await new Promise((r) => setTimeout(r, 100));
    } finally {
      plainWsServer.close();
      await new Promise<void>((resolve) => {
        plainHttpServer.close(() => resolve());
      });
    }
  });
});
