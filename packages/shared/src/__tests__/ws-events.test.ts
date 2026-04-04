import { describe, expect, it } from "vitest";
import {
  agentLogStreamSchema,
  escalationSchema,
  heartbeatSummarySchema,
  needsDecisionSchema,
  serverEventSchema,
  taskStatusUpdateSchema,
  usageSummaryEventSchema,
} from "../ws-events.js";

const ts = "2026-03-27T00:00:00Z";

describe("WebSocket Events", () => {
  describe("taskStatusUpdateSchema", () => {
    it("should validate a valid event", () => {
      const event = {
        type: "task-status-update",
        taskId: "task-001",
        oldState: "running",
        newState: "review",
        timestamp: ts,
      };
      expect(taskStatusUpdateSchema.parse(event)).toEqual(event);
    });

    it("should reject invalid states", () => {
      expect(() =>
        taskStatusUpdateSchema.parse({
          type: "task-status-update",
          taskId: "task-001",
          oldState: "invalid",
          newState: "review",
          timestamp: ts,
        }),
      ).toThrow();
    });

    it("should reject missing taskId", () => {
      expect(() =>
        taskStatusUpdateSchema.parse({
          type: "task-status-update",
          oldState: "running",
          newState: "review",
          timestamp: ts,
        }),
      ).toThrow();
    });
  });

  describe("agentLogStreamSchema", () => {
    it("should validate a valid event", () => {
      const event = {
        type: "agent-log-stream",
        taskId: "task-001",
        sessionId: "sess-001",
        message: "Processing...",
        timestamp: ts,
      };
      expect(agentLogStreamSchema.parse(event)).toEqual(event);
    });

    it("should reject empty sessionId", () => {
      expect(() =>
        agentLogStreamSchema.parse({
          type: "agent-log-stream",
          taskId: "task-001",
          sessionId: "",
          message: "test",
          timestamp: ts,
        }),
      ).toThrow();
    });

    it("should accept empty message", () => {
      const event = {
        type: "agent-log-stream",
        taskId: "task-001",
        sessionId: "sess-001",
        message: "",
        timestamp: ts,
      };
      expect(agentLogStreamSchema.parse(event)).toEqual(event);
    });
  });

  describe("needsDecisionSchema", () => {
    it("should validate a valid event", () => {
      const event = {
        type: "needs-decision",
        taskId: "task-001",
        entry: {
          description: "fix bug",
          repo: "my-app",
          raw: "fix bug @repo:my-app",
        },
        suggestion: "ai",
        confidence: "high",
        reason: "Simple code change",
        timestamp: ts,
      };
      expect(needsDecisionSchema.parse(event)).toEqual(event);
    });

    it("should reject invalid confidence level", () => {
      expect(() =>
        needsDecisionSchema.parse({
          type: "needs-decision",
          taskId: "task-001",
          entry: { description: "fix", raw: "fix" },
          suggestion: "ai",
          confidence: "very-high",
          reason: "test",
          timestamp: ts,
        }),
      ).toThrow();
    });

    it("should reject invalid suggestion", () => {
      expect(() =>
        needsDecisionSchema.parse({
          type: "needs-decision",
          taskId: "task-001",
          entry: { description: "fix", raw: "fix" },
          suggestion: "auto",
          confidence: "high",
          reason: "test",
          timestamp: ts,
        }),
      ).toThrow();
    });
  });

  describe("heartbeatSummarySchema", () => {
    it("should validate a valid event", () => {
      const event = {
        type: "heartbeat-summary",
        runningCount: 3,
        pendingTriageCount: 1,
        awaitingDecisionCount: 2,
        timestamp: ts,
      };
      const result = heartbeatSummarySchema.parse(event);
      expect(result.runningCount).toBe(3);
      expect(result.pendingTriageCount).toBe(1);
      expect(result.awaitingDecisionCount).toBe(2);
    });

    it("should accept zero counts", () => {
      const event = {
        type: "heartbeat-summary",
        runningCount: 0,
        pendingTriageCount: 0,
        awaitingDecisionCount: 0,
        timestamp: ts,
      };
      const result = heartbeatSummarySchema.parse(event);
      expect(result.runningCount).toBe(0);
      expect(result.pendingTriageCount).toBe(0);
      expect(result.awaitingDecisionCount).toBe(0);
    });

    it("should reject negative counts", () => {
      expect(() =>
        heartbeatSummarySchema.parse({
          type: "heartbeat-summary",
          runningCount: -1,
          pendingTriageCount: 0,
          awaitingDecisionCount: 0,
          timestamp: ts,
        }),
      ).toThrow();
    });

    it("should accept extended heartbeat with retryQueueCount and tokenTotals", () => {
      const event = {
        type: "heartbeat-summary",
        runningCount: 2,
        pendingTriageCount: 1,
        awaitingDecisionCount: 0,
        retryQueueCount: 3,
        tokenTotals: { input: 1000, output: 500, total: 1500 },
        runningSessions: [
          {
            taskId: "task-001",
            sessionId: "sess-abc",
            status: "running",
            elapsedMs: 5000,
          },
        ],
        timestamp: ts,
      };
      const result = heartbeatSummarySchema.parse(event);
      expect(result.retryQueueCount).toBe(3);
      expect(result.tokenTotals).toEqual({
        input: 1000,
        output: 500,
        total: 1500,
      });
      expect(result.runningSessions).toHaveLength(1);
      expect(result.runningSessions?.[0].taskId).toBe("task-001");
    });

    it("should default new fields when omitted", () => {
      const event = {
        type: "heartbeat-summary",
        runningCount: 0,
        pendingTriageCount: 0,
        awaitingDecisionCount: 0,
        timestamp: ts,
      };
      const result = heartbeatSummarySchema.parse(event);
      expect(result.retryQueueCount).toBe(0);
      expect(result.tokenTotals).toEqual({ input: 0, output: 0, total: 0 });
      expect(result.runningSessions).toEqual([]);
    });
  });

  describe("escalationSchema", () => {
    it("should validate a valid event", () => {
      const event = {
        type: "escalation",
        taskId: "task-001",
        reason: "Agent timeout",
        severity: "critical",
        timestamp: ts,
      };
      expect(escalationSchema.parse(event)).toEqual(event);
    });

    it("should accept all severity levels", () => {
      for (const severity of ["info", "warning", "critical"]) {
        expect(() =>
          escalationSchema.parse({
            type: "escalation",
            taskId: "task-001",
            reason: "test",
            severity,
            timestamp: ts,
          }),
        ).not.toThrow();
      }
    });

    it("should reject invalid severity", () => {
      expect(() =>
        escalationSchema.parse({
          type: "escalation",
          taskId: "task-001",
          reason: "test",
          severity: "fatal",
          timestamp: ts,
        }),
      ).toThrow();
    });
  });

  describe("usageSummaryEventSchema", () => {
    it("should validate a valid event", () => {
      const event = {
        type: "usage-summary",
        payload: {
          updatedAt: 1712345678000,
          providers: [
            {
              provider: "openai-codex",
              displayName: "ChatGPT Codex",
              windows: [{ label: "3h", usedPercent: 45.5 }],
              plan: "Plus",
            },
          ],
        },
      };
      expect(usageSummaryEventSchema.parse(event)).toEqual(event);
    });

    it("should accept empty providers array", () => {
      const event = {
        type: "usage-summary",
        payload: { updatedAt: 1712345678000, providers: [] },
      };
      expect(usageSummaryEventSchema.parse(event)).toEqual(event);
    });

    it("should accept provider with error field", () => {
      const event = {
        type: "usage-summary",
        payload: {
          updatedAt: 1712345678000,
          providers: [
            {
              provider: "anthropic",
              displayName: "Anthropic",
              windows: [],
              error: "Token expired",
            },
          ],
        },
      };
      const result = usageSummaryEventSchema.parse(event);
      expect(result.payload.providers[0].error).toBe("Token expired");
    });

    it("should be recognized by serverEventSchema discriminated union", () => {
      const event = {
        type: "usage-summary",
        payload: { updatedAt: 1712345678000, providers: [] },
      };
      const result = serverEventSchema.parse(event);
      expect(result.type).toBe("usage-summary");
    });

    it("should reject payload without updatedAt", () => {
      expect(() =>
        usageSummaryEventSchema.parse({
          type: "usage-summary",
          payload: { providers: [] },
        }),
      ).toThrow();
    });

    it("should reject payload where providers is not an array", () => {
      expect(() =>
        usageSummaryEventSchema.parse({
          type: "usage-summary",
          payload: { updatedAt: 1712345678000, providers: "not-array" },
        }),
      ).toThrow();
    });
  });

  describe("serverEventSchema (discriminated union)", () => {
    it("should parse task-status-update", () => {
      const event = {
        type: "task-status-update",
        taskId: "task-001",
        oldState: "running",
        newState: "done",
        timestamp: ts,
      };
      expect(serverEventSchema.parse(event).type).toBe("task-status-update");
    });

    it("should parse heartbeat-summary", () => {
      const event = {
        type: "heartbeat-summary",
        runningCount: 1,
        pendingTriageCount: 0,
        awaitingDecisionCount: 0,
        timestamp: ts,
      };
      expect(serverEventSchema.parse(event).type).toBe("heartbeat-summary");
    });

    it("should reject unknown event type", () => {
      expect(() =>
        serverEventSchema.parse({
          type: "unknown-event",
          timestamp: ts,
        }),
      ).toThrow();
    });
  });
});
