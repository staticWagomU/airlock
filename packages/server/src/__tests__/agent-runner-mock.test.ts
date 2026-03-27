import type { TaskMarkdown } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { MockAgentRunner } from "../agent-runner-mock.js";

describe("MockAgentRunner", () => {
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

  describe("initialize", () => {
    it("should create a session with a short UUID", async () => {
      const runner = new MockAgentRunner();
      const session = await runner.initialize("/tmp/workspace", makeTask());

      expect(session.sessionId).toHaveLength(8);
      expect(session.threadId).toHaveLength(8);
      expect(session.turnId).toHaveLength(8);
      expect(session.workspacePath).toBe("/tmp/workspace");
      expect(session.taskId).toBe("test-001");
    });

    it("should set initial status to running", async () => {
      const runner = new MockAgentRunner();
      const session = await runner.initialize("/tmp/workspace", makeTask());
      const status = await runner.getStatus(session);

      expect(status).toBe("running");
    });
  });

  describe("run", () => {
    it("should yield log and status-change events", async () => {
      const runner = new MockAgentRunner();
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const events = [];
      for await (const event of runner.run(session, "Do the task")) {
        events.push(event);
      }

      expect(events).toHaveLength(2);
      expect(events[0].type).toBe("log");
      expect(events[0].payload.message).toContain("test-001");
      expect(events[1].type).toBe("status-change");
      expect(events[1].payload.status).toBe("completed");
    });

    it("should set status to completed after run finishes", async () => {
      const runner = new MockAgentRunner();
      const session = await runner.initialize("/tmp/workspace", makeTask());

      for await (const _ of runner.run(session, "prompt")) {
        // consume events
      }

      const status = await runner.getStatus(session);
      expect(status).toBe("completed");
    });
  });

  describe("cancel", () => {
    it("should set session status to failed", async () => {
      const runner = new MockAgentRunner();
      const session = await runner.initialize("/tmp/workspace", makeTask());

      await runner.cancel(session);
      const status = await runner.getStatus(session);
      expect(status).toBe("failed");
    });
  });

  describe("getStatus", () => {
    it("should return failed for unknown sessions", async () => {
      const runner = new MockAgentRunner();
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
    it("should return fixed token usage values", async () => {
      const runner = new MockAgentRunner();
      const session = await runner.initialize("/tmp/workspace", makeTask());

      const usage = await runner.getTokenUsage(session);
      expect(usage).toEqual({ input: 100, output: 50, total: 150 });
    });
  });
});
