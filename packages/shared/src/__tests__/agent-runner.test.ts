import { describe, expect, it } from "vitest";
import {
  agentEventSchema,
  agentEventTypeSchema,
  agentRunnerConfigSchema,
  agentSessionSchema,
  agentStatusSchema,
  agentToolSchema,
  approvalPolicySchema,
  baseSessionStateSchema,
  sandboxModeSchema,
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

  describe("agentToolSchema", () => {
    const validTool = {
      name: "read_file",
      description: "Reads a file from the filesystem",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
      },
      safe: true,
    };

    it("should validate a valid tool", () => {
      expect(agentToolSchema.parse(validTool)).toEqual(validTool);
    });

    it("should validate a tool with empty parameters", () => {
      const tool = { ...validTool, parameters: {} };
      expect(agentToolSchema.parse(tool)).toEqual(tool);
    });

    it("should validate an unsafe tool", () => {
      const tool = { ...validTool, safe: false };
      expect(agentToolSchema.parse(tool)).toEqual(tool);
    });

    it("should reject empty name", () => {
      expect(() => agentToolSchema.parse({ ...validTool, name: "" })).toThrow();
    });

    it("should reject empty description", () => {
      expect(() =>
        agentToolSchema.parse({ ...validTool, description: "" }),
      ).toThrow();
    });

    it("should reject missing safe flag", () => {
      const { safe: _, ...noSafe } = validTool;
      expect(() => agentToolSchema.parse(noSafe)).toThrow();
    });

    it("should reject missing fields", () => {
      expect(() => agentToolSchema.parse({})).toThrow();
    });
  });

  describe("approvalPolicySchema", () => {
    it("should accept all valid policies", () => {
      for (const policy of ["never", "on-failure", "on-request"]) {
        expect(approvalPolicySchema.parse(policy)).toBe(policy);
      }
    });

    it("should reject invalid policy", () => {
      expect(() => approvalPolicySchema.parse("always")).toThrow();
    });
  });

  describe("sandboxModeSchema", () => {
    it("should accept all valid modes", () => {
      for (const mode of ["workspace-write", "read-only", "full-access"]) {
        expect(sandboxModeSchema.parse(mode)).toBe(mode);
      }
    });

    it("should reject invalid mode", () => {
      expect(() => sandboxModeSchema.parse("restricted")).toThrow();
    });
  });

  describe("agentRunnerConfigSchema", () => {
    it("should provide all defaults for empty input", () => {
      const result = agentRunnerConfigSchema.parse({});
      expect(result.autonomousMode).toBe(false);
      expect(result.maxIterations).toBe(20);
      expect(result.maxTurns).toBe(20);
      expect(result.approvalPolicy).toBe("on-failure");
      expect(result.sandboxMode).toBe("workspace-write");
    });

    it("should accept a fully specified config", () => {
      const config = {
        autonomousMode: true,
        maxIterations: 50,
        maxTurns: 30,
        approvalPolicy: "never" as const,
        sandboxMode: "full-access" as const,
      };
      expect(agentRunnerConfigSchema.parse(config)).toEqual(config);
    });

    it("should accept partial config and fill defaults", () => {
      const result = agentRunnerConfigSchema.parse({
        autonomousMode: true,
        maxIterations: 10,
      });
      expect(result.autonomousMode).toBe(true);
      expect(result.maxIterations).toBe(10);
      expect(result.maxTurns).toBe(20);
      expect(result.approvalPolicy).toBe("on-failure");
      expect(result.sandboxMode).toBe("workspace-write");
    });

    it("should reject non-positive maxIterations", () => {
      expect(() =>
        agentRunnerConfigSchema.parse({ maxIterations: 0 }),
      ).toThrow();
      expect(() =>
        agentRunnerConfigSchema.parse({ maxIterations: -1 }),
      ).toThrow();
    });

    it("should reject non-positive maxTurns", () => {
      expect(() => agentRunnerConfigSchema.parse({ maxTurns: 0 })).toThrow();
    });

    it("should reject invalid approvalPolicy", () => {
      expect(() =>
        agentRunnerConfigSchema.parse({ approvalPolicy: "always" }),
      ).toThrow();
    });

    it("should reject invalid sandboxMode", () => {
      expect(() =>
        agentRunnerConfigSchema.parse({ sandboxMode: "none" }),
      ).toThrow();
    });
  });
});
