import type {
  AgentRunner,
  AgentSession,
  OrchestratorMessage,
  TaskMarkdown,
  WorkerMessage,
} from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocketServer, type WebSocket as WsWebSocket } from "ws";
import { WorkerClient } from "../worker-client.js";

// ---- Helpers ----

function createMockAgentRunner(overrides?: Partial<AgentRunner>): AgentRunner {
  return {
    initialize: vi.fn().mockResolvedValue({
      sessionId: "sess-1",
      threadId: "thread-1",
      turnId: "turn-1",
      workspacePath: "/tmp/test",
      taskId: "task-1",
    } satisfies AgentSession),
    run: vi.fn().mockReturnValue(
      (async function* () {
        yield {
          type: "log" as const,
          timestamp: new Date().toISOString(),
          payload: { message: "Working..." },
        };
        yield {
          type: "status-change" as const,
          timestamp: new Date().toISOString(),
          payload: { status: "completed" },
        };
      })(),
    ),
    cancel: vi.fn().mockResolvedValue(undefined),
    getStatus: vi.fn().mockResolvedValue("completed"),
    getTokenUsage: vi
      .fn()
      .mockResolvedValue({ input: 100, output: 50, total: 150 }),
    cleanup: vi.fn(),
    ...overrides,
  };
}

function createTestTask(id = "task-1"): TaskMarkdown {
  const now = new Date().toISOString();
  return {
    id,
    source_line: `Test task ${id}`,
    state: "running",
    mode: "ai",
    repo: "test-repo",
    host: "localhost",
    agent: "claude-code",
    priority: 5,
    created_at: now,
    updated_at: now,
    workspace: "/tmp/test",
    branch: "main",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
  };
}

function createTestServer(): {
  wss: WebSocketServer;
  port: number;
  close: () => Promise<void>;
  waitForConnection: () => Promise<WsWebSocket>;
} {
  const wss = new WebSocketServer({ port: 0 });
  const port = (wss.address() as { port: number }).port;
  return {
    wss,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        // Close all existing connections
        for (const client of wss.clients) {
          client.close();
        }
        wss.close(() => resolve());
      }),
    waitForConnection: () =>
      new Promise<WsWebSocket>((resolve) => {
        wss.once("connection", (ws) => resolve(ws));
      }),
  };
}

function waitForMessage(ws: WsWebSocket): Promise<WorkerMessage> {
  return new Promise((resolve) => {
    ws.once("message", (data) => {
      resolve(JSON.parse(String(data)));
    });
  });
}

function sendToClient(ws: WsWebSocket, msg: OrchestratorMessage): void {
  ws.send(JSON.stringify(msg));
}

function waitForEvent(
  emitter: WorkerClient,
  event: string,
  timeoutMs = 2000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout waiting for event: ${event}`)),
      timeoutMs,
    );
    emitter.once(event, (...args: unknown[]) => {
      clearTimeout(timer);
      resolve(args.length === 1 ? args[0] : args);
    });
  });
}

// Collect all messages from the server-side WebSocket
function collectMessages(ws: WsWebSocket): WorkerMessage[] {
  const messages: WorkerMessage[] = [];
  ws.on("message", (data) => {
    messages.push(JSON.parse(String(data)));
  });
  return messages;
}

// Wait for a specific message type
function waitForMessageOfType(
  ws: WsWebSocket,
  type: string,
  timeoutMs = 2000,
): Promise<WorkerMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout waiting for message type: ${type}`)),
      timeoutMs,
    );
    const handler = (data: unknown) => {
      const msg: WorkerMessage = JSON.parse(String(data));
      if (msg.type === type) {
        clearTimeout(timer);
        ws.off("message", handler);
        resolve(msg);
      }
    };
    ws.on("message", handler);
  });
}

// Small delay helper
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- Mock fs/promises mkdir ----
vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
}));

// ---- Tests ----

describe("WorkerClient", () => {
  let server: ReturnType<typeof createTestServer>;
  let client: WorkerClient;
  let mockRunner: AgentRunner;

  beforeEach(() => {
    server = createTestServer();
    mockRunner = createMockAgentRunner();
  });

  afterEach(async () => {
    // Ensure client disconnects without reconnect attempts
    if (client) {
      try {
        await client.disconnect();
      } catch {
        // ignore
      }
    }
    await server.close();
  });

  function createClient(
    overrides?: Partial<
      Parameters<typeof WorkerClient.prototype.connect>[0]
    > & { maxConcurrent?: number; heartbeatIntervalMs?: number },
  ): WorkerClient {
    client = new WorkerClient({
      serverUrl: `ws://127.0.0.1:${server.port}`,
      hostname: "test-host",
      capabilities: ["claude-code"],
      maxConcurrent: overrides?.maxConcurrent ?? 2,
      agentRunner: mockRunner,
      workspaceRoot: "/tmp/symphony-test",
      heartbeatIntervalMs: overrides?.heartbeatIntervalMs,
    });
    return client;
  }

  // Helper: connect and register in one go
  async function connectAndRegister(opts?: {
    maxConcurrent?: number;
    heartbeatIntervalMs?: number;
  }): Promise<{ serverWs: WsWebSocket }> {
    createClient(opts);
    const connPromise = server.waitForConnection();
    await client.connect();
    const serverWs = await connPromise;

    // Wait for register message
    const registerMsg = await waitForMessage(serverWs);
    expect(registerMsg.type).toBe("worker-register");

    // Send worker-registered from server
    sendToClient(serverWs, {
      type: "worker-registered",
      workerId: "worker-001",
      config: {
        heartbeatIntervalMs: opts?.heartbeatIntervalMs ?? 30_000,
        leaseTtlMs: 60_000,
        leaseRenewalMarginMs: 5_000,
      },
    });

    // Allow the client to process the registered message
    await delay(50);

    return { serverWs };
  }

  describe("connection", () => {
    it("should connect and send worker-register message", async () => {
      createClient();
      const connPromise = server.waitForConnection();
      await client.connect();
      const serverWs = await connPromise;

      const msg = await waitForMessage(serverWs);
      expect(msg.type).toBe("worker-register");
      expect(msg).toMatchObject({
        type: "worker-register",
        hostname: "test-host",
        capabilities: ["claude-code"],
        maxConcurrent: 2,
      });
    });

    it("should emit 'connected' event on successful connection", async () => {
      createClient();
      const eventPromise = waitForEvent(client, "connected");
      await client.connect();
      await eventPromise; // Resolves if 'connected' was emitted
    });

    it("should emit 'registered' event after receiving worker-registered", async () => {
      createClient();
      const connPromise = server.waitForConnection();
      const registeredPromise = waitForEvent(client, "registered");
      await client.connect();
      const serverWs = await connPromise;

      // Wait for register message first
      await waitForMessage(serverWs);

      // Send worker-registered from server
      sendToClient(serverWs, {
        type: "worker-registered",
        workerId: "worker-001",
        config: {
          heartbeatIntervalMs: 30_000,
          leaseTtlMs: 60_000,
          leaseRenewalMarginMs: 5_000,
        },
      });

      const eventData = await registeredPromise;
      expect(eventData).toEqual({ workerId: "worker-001" });
      expect(client.getWorkerId()).toBe("worker-001");
    });
  });

  describe("heartbeat", () => {
    it("should send heartbeat at configured interval after registration", async () => {
      vi.useFakeTimers();
      try {
        createClient({ heartbeatIntervalMs: 1000 });
        const connPromise = server.waitForConnection();

        // connect() returns a promise that resolves on 'open'
        const connectPromise = client.connect();
        await vi.advanceTimersByTimeAsync(0);
        const serverWs = await connPromise;
        await connectPromise;

        // Wait for the register message
        const registerMsg = await waitForMessage(serverWs);
        expect(registerMsg.type).toBe("worker-register");

        // Send worker-registered
        sendToClient(serverWs, {
          type: "worker-registered",
          workerId: "worker-hb",
          config: {
            heartbeatIntervalMs: 1000,
            leaseTtlMs: 60_000,
            leaseRenewalMarginMs: 5_000,
          },
        });

        // Let the registered message propagate
        await vi.advanceTimersByTimeAsync(50);

        // Set up message listener for heartbeat
        const heartbeatPromise = waitForMessageOfType(
          serverWs,
          "worker-heartbeat",
          5000,
        );

        // Advance timer past heartbeat interval
        await vi.advanceTimersByTimeAsync(1100);

        const hb = await heartbeatPromise;
        expect(hb.type).toBe("worker-heartbeat");
        expect(hb).toMatchObject({
          type: "worker-heartbeat",
          workerId: "worker-hb",
          leaseTokens: [],
          runningTaskIds: [],
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it("should include running task lease tokens in heartbeat", async () => {
      vi.useFakeTimers();
      try {
        // Use a slow runner that never finishes
        const neverFinishRunner = createMockAgentRunner({
          run: vi.fn().mockReturnValue(
            (async function* () {
              // Yield one event then hang
              yield {
                type: "log" as const,
                timestamp: new Date().toISOString(),
                payload: { message: "Starting..." },
              };
              // Never return — the generator stays open
              await new Promise(() => {});
            })(),
          ),
        });
        mockRunner = neverFinishRunner;

        createClient({ heartbeatIntervalMs: 500 });
        const connPromise = server.waitForConnection();
        const connectPromise = client.connect();
        await vi.advanceTimersByTimeAsync(0);
        const serverWs = await connPromise;
        await connectPromise;

        // Register
        await waitForMessage(serverWs);
        sendToClient(serverWs, {
          type: "worker-registered",
          workerId: "worker-lease",
          config: {
            heartbeatIntervalMs: 500,
            leaseTtlMs: 60_000,
            leaseRenewalMarginMs: 5_000,
          },
        });
        await vi.advanceTimersByTimeAsync(50);

        // Assign a task
        sendToClient(serverWs, {
          type: "task-assign",
          task: createTestTask("task-lease-1"),
          leaseToken: "lease-token-abc",
          leaseTtlMs: 60_000,
          prompt: "Do something",
          agentRunner: "claude-code",
        });

        // Let task start
        await vi.advanceTimersByTimeAsync(100);

        // Listen for heartbeat with leaseTokens
        const heartbeatPromise = waitForMessageOfType(
          serverWs,
          "worker-heartbeat",
          5000,
        );

        // Advance past heartbeat interval
        await vi.advanceTimersByTimeAsync(600);

        const hb = await heartbeatPromise;
        expect(hb.type).toBe("worker-heartbeat");
        if (hb.type === "worker-heartbeat") {
          expect(hb.leaseTokens).toContain("lease-token-abc");
          expect(hb.runningTaskIds).toContain("task-lease-1");
        }
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("task execution", () => {
    it("should execute assigned task and report completion", async () => {
      const { serverWs } = await connectAndRegister();
      const messages = collectMessages(serverWs);

      // Assign a task
      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-exec-1"),
        leaseToken: "lease-exec-1",
        leaseTtlMs: 60_000,
        prompt: "Implement feature X",
        agentRunner: "claude-code",
      });

      // Wait for complete message
      const completeMsg = await waitForMessageOfType(
        serverWs,
        "worker-task-complete",
        3000,
      );
      expect(completeMsg).toMatchObject({
        type: "worker-task-complete",
        leaseToken: "lease-exec-1",
        taskId: "task-exec-1",
        result: "succeeded",
        tokenUsage: { input: 100, output: 50, total: 150 },
      });

      // Should have sent at least one progress message (for the "log" event)
      const progressMsgs = messages.filter(
        (m) => m.type === "worker-task-progress",
      );
      expect(progressMsgs.length).toBeGreaterThanOrEqual(1);

      // Verify agentRunner methods were called
      expect(mockRunner.initialize).toHaveBeenCalled();
      expect(mockRunner.run).toHaveBeenCalled();
      expect(mockRunner.getTokenUsage).toHaveBeenCalled();
      expect(mockRunner.cleanup).toHaveBeenCalled();
    });

    it("should report failure when task execution throws", async () => {
      mockRunner = createMockAgentRunner({
        run: vi.fn().mockReturnValue(
          (async function* () {
            yield {
              type: "log" as const,
              timestamp: new Date().toISOString(),
              payload: { message: "Starting..." },
            };
            throw new Error("Agent crashed");
          })(),
        ),
      });

      const { serverWs } = await connectAndRegister();

      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-fail-1"),
        leaseToken: "lease-fail-1",
        leaseTtlMs: 60_000,
        prompt: "Do something",
        agentRunner: "claude-code",
      });

      const failMsg = await waitForMessageOfType(
        serverWs,
        "worker-task-failed",
        3000,
      );
      expect(failMsg).toMatchObject({
        type: "worker-task-failed",
        leaseToken: "lease-fail-1",
        taskId: "task-fail-1",
        error: "Agent crashed",
        phase: "failed",
      });
    });

    it("should reject task-assign when at capacity", async () => {
      // Create a runner that never finishes
      const neverFinishRunner = createMockAgentRunner({
        run: vi.fn().mockImplementation(() =>
          (async function* () {
            yield {
              type: "log" as const,
              timestamp: new Date().toISOString(),
              payload: { message: "Working..." },
            };
            await new Promise(() => {}); // Never resolves
          })(),
        ),
      });
      mockRunner = neverFinishRunner;

      const { serverWs } = await connectAndRegister({ maxConcurrent: 1 });

      // First task — accepted
      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-cap-1"),
        leaseToken: "lease-cap-1",
        leaseTtlMs: 60_000,
        prompt: "Task 1",
        agentRunner: "claude-code",
      });

      // Wait for the first task to be picked up
      await delay(100);
      expect(client.getRunningTaskCount()).toBe(1);

      // Second task — should be rejected (at capacity)
      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-cap-2"),
        leaseToken: "lease-cap-2",
        leaseTtlMs: 60_000,
        prompt: "Task 2",
        agentRunner: "claude-code",
      });

      const failMsg = await waitForMessageOfType(
        serverWs,
        "worker-task-failed",
        3000,
      );
      expect(failMsg).toMatchObject({
        type: "worker-task-failed",
        leaseToken: "lease-cap-2",
        taskId: "task-cap-2",
        error: "Worker at capacity",
      });
    });
  });

  describe("task cancellation", () => {
    it("should cancel task on task-cancel message", async () => {
      const neverFinishRunner = createMockAgentRunner({
        run: vi.fn().mockImplementation(() =>
          (async function* () {
            yield {
              type: "log" as const,
              timestamp: new Date().toISOString(),
              payload: { message: "Working..." },
            };
            await new Promise(() => {}); // Never resolves
          })(),
        ),
      });
      mockRunner = neverFinishRunner;

      const { serverWs } = await connectAndRegister();

      // Assign a task
      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-cancel-1"),
        leaseToken: "lease-cancel-1",
        leaseTtlMs: 60_000,
        prompt: "Do something",
        agentRunner: "claude-code",
      });

      // Wait for task to start
      await delay(100);
      expect(client.getRunningTaskCount()).toBe(1);

      // Send cancel
      sendToClient(serverWs, {
        type: "task-cancel",
        taskId: "task-cancel-1",
        leaseToken: "lease-cancel-1",
        reason: "User requested cancellation",
      });

      // Wait for cancel to propagate
      await delay(100);
      expect(mockRunner.cancel).toHaveBeenCalled();
    });

    it("should cancel task on lease-revoked message", async () => {
      const neverFinishRunner = createMockAgentRunner({
        run: vi.fn().mockImplementation(() =>
          (async function* () {
            yield {
              type: "log" as const,
              timestamp: new Date().toISOString(),
              payload: { message: "Working..." },
            };
            await new Promise(() => {}); // Never resolves
          })(),
        ),
      });
      mockRunner = neverFinishRunner;

      const { serverWs } = await connectAndRegister();

      // Assign a task
      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-revoke-1"),
        leaseToken: "lease-revoke-1",
        leaseTtlMs: 60_000,
        prompt: "Do something",
        agentRunner: "claude-code",
      });

      // Wait for task to start
      await delay(100);
      expect(client.getRunningTaskCount()).toBe(1);

      // Send lease-revoked
      sendToClient(serverWs, {
        type: "lease-revoked",
        leaseToken: "lease-revoke-1",
        taskId: "task-revoke-1",
        reason: "Lease expired",
      });

      // Wait for cancel to propagate
      await delay(100);
      expect(mockRunner.cancel).toHaveBeenCalled();
    });
  });

  describe("disconnect", () => {
    it("should cancel all running tasks on disconnect", async () => {
      const neverFinishRunner = createMockAgentRunner({
        run: vi.fn().mockImplementation(() =>
          (async function* () {
            yield {
              type: "log" as const,
              timestamp: new Date().toISOString(),
              payload: { message: "Working..." },
            };
            await new Promise(() => {}); // Never resolves
          })(),
        ),
      });
      mockRunner = neverFinishRunner;

      const { serverWs } = await connectAndRegister();

      // Assign a task
      sendToClient(serverWs, {
        type: "task-assign",
        task: createTestTask("task-dc-1"),
        leaseToken: "lease-dc-1",
        leaseTtlMs: 60_000,
        prompt: "Do something",
        agentRunner: "claude-code",
      });

      // Wait for task to start
      await delay(100);
      expect(client.getRunningTaskCount()).toBe(1);

      // Listen for disconnected event
      const disconnectedPromise = waitForEvent(client, "disconnected");

      // Disconnect
      await client.disconnect();

      await disconnectedPromise;
      expect(mockRunner.cancel).toHaveBeenCalled();
      expect(client.getRunningTaskCount()).toBe(0);
    });
  });
});
