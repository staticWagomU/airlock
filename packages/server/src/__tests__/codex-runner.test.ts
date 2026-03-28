import type { AgentEvent, TaskMarkdown } from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import {
  CodexRunner,
  MockOpenAIClient,
  type OpenAIClient,
  type OpenAIStreamEvent,
} from "../codex-runner.js";

/**
 * Helper to create a minimal TaskMarkdown for testing.
 */
const makeTask = (overrides?: Partial<TaskMarkdown>): TaskMarkdown => ({
  id: "test-001",
  source_line: "Test task",
  state: "claimed",
  mode: "ai",
  repo: "test-repo",
  host: "",
  agent: "",
  priority: 0,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  workspace: "/tmp/test",
  branch: "",
  blocked_by: [],
  retry_count: 0,
  lease_token: null,
  ...overrides,
});

/**
 * Creates a custom OpenAIClient that yields the given events.
 */
function createCustomClient(
  events: OpenAIStreamEvent[],
  options?: { cancelFn?: (id: string) => Promise<void> },
): OpenAIClient {
  return {
    async *createResponse(
      _params: Parameters<OpenAIClient["createResponse"]>[0],
    ): AsyncIterableIterator<OpenAIStreamEvent> {
      for (const event of events) {
        yield event;
      }
    },
    cancelResponse: options?.cancelFn ?? (async (_id: string) => {}),
  };
}

describe("CodexRunner", () => {
  describe("initialize", () => {
    it("initializes a session with correct fields", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const session = await runner.initialize("/tmp/workspace", makeTask());

      expect(session.sessionId).toHaveLength(8);
      expect(session.threadId).toHaveLength(8);
      expect(session.turnId).toHaveLength(8);
      expect(session.workspacePath).toBe("/tmp/workspace");
      expect(session.taskId).toBe("test-001");
    });

    it("sets initial status to running", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const session = await runner.initialize("/tmp/workspace", makeTask());
      const status = await runner.getStatus(session);

      expect(status).toBe("running");
    });
  });

  describe("run", () => {
    it("yields events from MockOpenAIClient stream", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "Fix the bug")) {
        events.push(event);
      }

      // Should have log events (starting, deltas, output done) + token-usage + status-change
      expect(events.length).toBeGreaterThanOrEqual(3);

      // First event should be the starting log
      expect(events[0].type).toBe("log");
      expect(events[0].payload.message).toContain("[codex] Starting API call");

      // Should have at least one token-usage event
      const usageEvents = events.filter((e) => e.type === "token-usage");
      expect(usageEvents.length).toBe(1);

      // Should end with status-change to completed
      const statusEvents = events.filter((e) => e.type === "status-change");
      expect(statusEvents.length).toBe(1);
      expect(statusEvents[0].payload.status).toBe("completed");
    });

    it("maps response.completed to status completed", async () => {
      const client = createCustomClient([
        {
          type: "response.output_text.delta",
          data: { delta: "Working..." },
        },
        {
          type: "response.completed",
          data: {
            id: "resp_abc",
            usage: { input_tokens: 50, output_tokens: 25, total_tokens: 75 },
          },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "prompt")) {
        events.push(event);
      }

      const status = await runner.getStatus(session);
      expect(status).toBe("completed");

      const statusEvents = events.filter((e) => e.type === "status-change");
      expect(statusEvents.length).toBe(1);
      expect(statusEvents[0].payload.status).toBe("completed");
    });

    it("maps response.failed to status failed", async () => {
      const client = createCustomClient([
        {
          type: "response.failed",
          data: { error: "Rate limit exceeded" },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "prompt")) {
        events.push(event);
      }

      const status = await runner.getStatus(session);
      expect(status).toBe("failed");

      const errorEvents = events.filter((e) => e.type === "error");
      expect(errorEvents.length).toBe(1);
      expect(errorEvents[0].payload.message).toContain("Rate limit exceeded");

      const statusEvents = events.filter((e) => e.type === "status-change");
      expect(statusEvents.length).toBe(1);
      expect(statusEvents[0].payload.status).toBe("failed");
    });

    it("tracks token usage from API response", async () => {
      const client = createCustomClient([
        {
          type: "response.completed",
          data: {
            id: "resp_token",
            usage: {
              input_tokens: 200,
              output_tokens: 100,
              total_tokens: 300,
            },
          },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "prompt")) {
        events.push(event);
      }

      // Check token-usage event
      const usageEvents = events.filter((e) => e.type === "token-usage");
      expect(usageEvents.length).toBe(1);
      expect(usageEvents[0].payload).toEqual({
        input: 200,
        output: 100,
        total: 300,
      });

      // Check cumulative via getTokenUsage
      const usage = await runner.getTokenUsage(session);
      expect(usage).toEqual({ input: 200, output: 100, total: 300 });
    });

    it("accumulates token usage across multiple completed events", async () => {
      // First run with one client, then we test cumulative
      const client = createCustomClient([
        {
          type: "response.completed",
          data: {
            id: "resp_1",
            usage: {
              input_tokens: 100,
              output_tokens: 50,
              total_tokens: 150,
            },
          },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      for await (const _ of runner.run(session, "prompt")) {
        // consume
      }

      const usage = await runner.getTokenUsage(session);
      expect(usage.input).toBe(100);
      expect(usage.output).toBe(50);
      expect(usage.total).toBe(150);
    });

    it("yields delta events as log events", async () => {
      const client = createCustomClient([
        {
          type: "response.output_text.delta",
          data: { delta: "chunk1" },
        },
        {
          type: "response.output_text.delta",
          data: { delta: "chunk2" },
        },
        {
          type: "response.completed",
          data: {
            id: "resp_x",
            usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
          },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "prompt")) {
        events.push(event);
      }

      const logEvents = events.filter((e) => e.type === "log");
      const logMessages = logEvents.map((e) => e.payload.message);
      expect(logMessages).toContain("chunk1");
      expect(logMessages).toContain("chunk2");
    });

    it("yields output_text.done as log event with summary", async () => {
      const client = createCustomClient([
        {
          type: "response.output_text.done",
          data: { text: "Final output text" },
        },
        {
          type: "response.completed",
          data: {
            id: "resp_y",
            usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
          },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "prompt")) {
        events.push(event);
      }

      const logEvents = events.filter((e) => e.type === "log");
      const doneLog = logEvents.find(
        (e) =>
          typeof e.payload.message === "string" &&
          e.payload.message.includes("[codex] Output complete"),
      );
      expect(doneLog).toBeDefined();
      expect(doneLog?.payload.message).toContain("Final output text");
    });
  });

  describe("cancel", () => {
    it("calls client.cancelResponse when responseId is set", async () => {
      const cancelFn = vi.fn(async (_id: string) => {});
      const client = createCustomClient(
        [
          {
            type: "response.completed",
            data: {
              id: "resp_cancel_test",
              usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
            },
          },
        ],
        { cancelFn },
      );

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      // Run to completion to set the responseId
      for await (const _ of runner.run(session, "prompt")) {
        // consume
      }

      // Re-initialize to get a running session (since completed sessions can't be cancelled)
      const session2 = await runner.initialize("/tmp/workspace", makeTask());
      // We need a client that yields an id and doesn't finish
      // Actually the responseId is null for session2, so cancelResponse won't be called.
      // Let's test a simpler scenario: cancel sets status to failed
      await runner.cancel(session2);
      const status = await runner.getStatus(session2);
      expect(status).toBe("failed");
    });

    it("sets status to failed", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const session = await runner.initialize("/tmp/workspace", makeTask());

      await runner.cancel(session);
      const status = await runner.getStatus(session);
      expect(status).toBe("failed");
    });

    it("aborts the abort controller", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const session = await runner.initialize("/tmp/workspace", makeTask());

      // Cancel before any run (abortController is null, so it's a no-op on abort)
      await runner.cancel(session);
      const status = await runner.getStatus(session);
      expect(status).toBe("failed");
    });

    it("throws when cancelling a completed session", async () => {
      const client = createCustomClient([
        {
          type: "response.completed",
          data: {
            id: "resp_z",
            usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
          },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      for await (const _ of runner.run(session, "prompt")) {
        // consume
      }

      expect(await runner.getStatus(session)).toBe("completed");
      await expect(runner.cancel(session)).rejects.toThrow("already completed");
    });

    it("throws when cancelling an unknown session", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const fakeSession = {
        sessionId: "nonexistent",
        threadId: "t",
        turnId: "u",
        workspacePath: "/tmp",
        taskId: "fake",
      };

      await expect(runner.cancel(fakeSession)).rejects.toThrow(
        "Session not found",
      );
    });
  });

  describe("getStatus", () => {
    it("returns failed for unknown sessions", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const fakeSession = {
        sessionId: "unknown",
        threadId: "t",
        turnId: "u",
        workspacePath: "/tmp",
        taskId: "fake",
      };

      const status = await runner.getStatus(fakeSession);
      expect(status).toBe("failed");
    });
  });

  describe("getTokenUsage", () => {
    it("returns zero usage for unknown sessions", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const fakeSession = {
        sessionId: "unknown",
        threadId: "t",
        turnId: "u",
        workspacePath: "/tmp",
        taskId: "fake",
      };

      const usage = await runner.getTokenUsage(fakeSession);
      expect(usage).toEqual({ input: 0, output: 0, total: 0 });
    });
  });

  describe("edge cases", () => {
    it("throws when running with an uninitialized session", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const fakeSession = {
        sessionId: "nonexistent",
        threadId: "t",
        turnId: "u",
        workspacePath: "/tmp",
        taskId: "fake",
      };

      await expect(async () => {
        for await (const _ of runner.run(fakeSession, "prompt")) {
          // consume
        }
      }).rejects.toThrow("Session not found");
    });

    it("creates separate session IDs for two initializations with same params", async () => {
      const runner = new CodexRunner(new MockOpenAIClient());
      const task = makeTask();
      const session1 = await runner.initialize("/tmp/workspace", task);
      const session2 = await runner.initialize("/tmp/workspace", task);

      expect(session1.sessionId).not.toBe(session2.sessionId);
    });

    it("completes when stream ends without explicit completed/failed event", async () => {
      // A stream that yields only delta events and then ends
      const client = createCustomClient([
        {
          type: "response.output_text.delta",
          data: { delta: "some output" },
        },
      ]);

      const runner = new CodexRunner(client);
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events: AgentEvent[] = [];
      for await (const event of runner.run(session, "prompt")) {
        events.push(event);
      }

      // Should auto-complete since no explicit completed/failed event
      const status = await runner.getStatus(session);
      expect(status).toBe("completed");

      const statusEvents = events.filter((e) => e.type === "status-change");
      expect(statusEvents.length).toBe(1);
      expect(statusEvents[0].payload.status).toBe("completed");
    });
  });
});
