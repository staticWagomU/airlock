import { describe, expect, it } from "vitest";
import {
  agentEventSchema,
  agentEventTypeSchema,
  agentSessionSchema,
  agentStatusSchema,
  baseSessionStateSchema,
  tokenUsageSchema,
} from "../agent-runner.js";

describe("AgentRunner schemas", () => {
  describe("agentSessionSchema", () => {
    const validSession = {
      sessionId: "sess-001",
      threadId: "thread-001",
      turnId: "turn-001",
      workspacePath: "/workspaces/my-app",
      taskId: "task-001",
    };

    it("should validate a complete session", () => {
      expect(agentSessionSchema.parse(validSession)).toEqual(validSession);
    });

    it("should reject empty sessionId", () => {
      expect(() =>
        agentSessionSchema.parse({ ...validSession, sessionId: "" }),
      ).toThrow();
    });

    it("should reject missing fields", () => {
      expect(() => agentSessionSchema.parse({})).toThrow();
    });
  });

  describe("agentEventSchema", () => {
    it("should validate a log event", () => {
      const event = {
        type: "log",
        timestamp: "2026-03-27T00:00:00Z",
        payload: { message: "hello" },
      };
      expect(agentEventSchema.parse(event)).toEqual(event);
    });

    it("should validate a status-change event", () => {
      const event = {
        type: "status-change",
        timestamp: "2026-03-27T00:00:00Z",
        payload: { from: "running", to: "completed" },
      };
      expect(agentEventSchema.parse(event)).toEqual(event);
    });

    it("should validate a token-usage event", () => {
      const event = {
        type: "token-usage",
        timestamp: "2026-03-27T00:00:00Z",
        payload: { input: 100, output: 50 },
      };
      expect(agentEventSchema.parse(event)).toEqual(event);
    });

    it("should validate an error event", () => {
      const event = {
        type: "error",
        timestamp: "2026-03-27T00:00:00Z",
        payload: { message: "something went wrong" },
      };
      expect(agentEventSchema.parse(event)).toEqual(event);
    });

    it("should reject invalid event type", () => {
      expect(() =>
        agentEventSchema.parse({
          type: "unknown",
          timestamp: "2026-03-27T00:00:00Z",
          payload: {},
        }),
      ).toThrow();
    });

    it("should reject invalid timestamp", () => {
      expect(() =>
        agentEventSchema.parse({
          type: "log",
          timestamp: "not-a-date",
          payload: {},
        }),
      ).toThrow();
    });
  });

  describe("agentEventTypeSchema", () => {
    it("should accept all valid event types", () => {
      for (const type of ["log", "status-change", "token-usage", "error"]) {
        expect(agentEventTypeSchema.parse(type)).toBe(type);
      }
    });

    it("should reject invalid event types", () => {
      expect(() => agentEventTypeSchema.parse("invalid")).toThrow();
    });
  });

  describe("agentStatusSchema", () => {
    it("should accept running", () => {
      expect(agentStatusSchema.parse("running")).toBe("running");
    });

    it("should accept completed", () => {
      expect(agentStatusSchema.parse("completed")).toBe("completed");
    });

    it("should accept failed", () => {
      expect(agentStatusSchema.parse("failed")).toBe("failed");
    });

    it("should reject invalid status", () => {
      expect(() => agentStatusSchema.parse("pending")).toThrow();
    });
  });

  describe("tokenUsageSchema", () => {
    it("should validate valid usage", () => {
      const usage = { input: 100, output: 50, total: 150 };
      expect(tokenUsageSchema.parse(usage)).toEqual(usage);
    });

    it("should accept zero values", () => {
      const usage = { input: 0, output: 0, total: 0 };
      expect(tokenUsageSchema.parse(usage)).toEqual(usage);
    });

    it("should reject negative values", () => {
      expect(() =>
        tokenUsageSchema.parse({ input: -1, output: 0, total: 0 }),
      ).toThrow();
    });
  });

  describe("baseSessionStateSchema", () => {
    const validState = {
      session: {
        sessionId: "sess-001",
        threadId: "thread-001",
        turnId: "turn-001",
        workspacePath: "/workspaces/my-app",
        taskId: "task-001",
      },
      status: "running" as const,
      tokenUsage: { input: 0, output: 0, total: 0 },
    };

    it("should validate a valid base session state", () => {
      expect(baseSessionStateSchema.parse(validState)).toEqual(validState);
    });

    it("should accept optional completedAt", () => {
      const withCompletedAt = { ...validState, completedAt: 1711584000000 };
      expect(baseSessionStateSchema.parse(withCompletedAt)).toEqual(
        withCompletedAt,
      );
    });

    it("should validate without completedAt", () => {
      const result = baseSessionStateSchema.parse(validState);
      expect(result.completedAt).toBeUndefined();
    });

    it("should reject invalid status", () => {
      expect(() =>
        baseSessionStateSchema.parse({ ...validState, status: "pending" }),
      ).toThrow();
    });

    it("should reject missing session", () => {
      const { session: _, ...withoutSession } = validState;
      expect(() => baseSessionStateSchema.parse(withoutSession)).toThrow();
    });

    it("should reject missing tokenUsage", () => {
      const { tokenUsage: _, ...withoutUsage } = validState;
      expect(() => baseSessionStateSchema.parse(withoutUsage)).toThrow();
    });
  });
});
