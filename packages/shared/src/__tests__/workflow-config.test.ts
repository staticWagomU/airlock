import { describe, expect, it } from "vitest";
import { workflowConfigSchema } from "../workflow-config.js";

describe("WorkflowConfig", () => {
  describe("workflowConfigSchema", () => {
    it("should provide all defaults for minimal input", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
      });
      expect(result.tracker.kind).toBe("inbox");
      expect(result.tracker.active_states).toEqual([
        "unclaimed",
        "claimed",
        "running",
        "review",
      ]);
      expect(result.tracker.terminal_states).toEqual(["done", "cancelled"]);
      expect(result.polling.interval_ms).toBe(5000);
      expect(result.workspace.root).toBe("~/symphony-workspaces/");
      expect(result.hooks.timeout_ms).toBe(60000);
      expect(result.hooks.after_create).toBeUndefined();
      expect(result.agent.max_concurrent_agents).toBe(10);
      expect(result.agent.max_retry_backoff_ms).toBe(300000);
    });

    it("should accept a fully specified config", () => {
      const config = {
        tracker: {
          kind: "github",
          active_states: ["open"],
          terminal_states: ["closed"],
        },
        polling: { interval_ms: 10000 },
        workspace: { root: "/tmp/workspaces/" },
        hooks: {
          after_create: "echo created",
          before_run: "echo before",
          after_run: "echo after",
          before_remove: "echo remove",
          timeout_ms: 30000,
        },
        agent: {
          max_concurrent_agents: 5,
          max_retry_backoff_ms: 60000,
          max_concurrent_agents_by_state: {},
          max_turns: 20,
        },
        codex: {
          command: "codex app-server",
          approval_policy: "never",
          thread_sandbox: "workspace-write",
          turn_sandbox_policy: "workspace-write",
          turn_timeout_ms: 3600000,
          read_timeout_ms: 5000,
          stall_timeout_ms: 300000,
        },
      };
      const result = workflowConfigSchema.parse(config);
      expect(result).toEqual(config);
    });

    it("should accept partial config and fill defaults", () => {
      const result = workflowConfigSchema.parse({
        tracker: { kind: "github" },
        polling: { interval_ms: 3000 },
      });
      expect(result.tracker.kind).toBe("github");
      expect(result.polling.interval_ms).toBe(3000);
      expect(result.workspace.root).toBe("~/symphony-workspaces/");
      expect(result.agent.max_concurrent_agents).toBe(10);
    });

    it("should reject non-positive polling interval", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          polling: { interval_ms: 0 },
        }),
      ).toThrow();
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          polling: { interval_ms: -1 },
        }),
      ).toThrow();
    });

    it("should reject non-positive max_concurrent_agents", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          agent: { max_concurrent_agents: 0 },
        }),
      ).toThrow();
    });

    it("should reject non-positive timeout_ms in hooks", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          hooks: { timeout_ms: -1 },
        }),
      ).toThrow();
    });
  });

  describe("workflowConfigSchema - extended fields", () => {
    it("should not include optional sections by default", () => {
      const result = workflowConfigSchema.parse({ tracker: {} });
      expect(result.memory).toBeUndefined();
      expect(result.subAgents).toBeUndefined();
      expect(result.mcp).toBeUndefined();
      expect(result.context).toBeUndefined();
    });

    it("should accept memory section with defaults", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        memory: {},
      });
      expect(result.memory).toEqual({
        enabled: false,
        path: "~/.symphony/memory.json",
        injectIntoPrompt: true,
      });
    });

    it("should accept memory section with custom values", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        memory: {
          enabled: true,
          path: "/custom/memory.json",
          injectIntoPrompt: false,
        },
      });
      expect(result.memory).toEqual({
        enabled: true,
        path: "/custom/memory.json",
        injectIntoPrompt: false,
      });
    });

    it("should accept subAgents section with defaults", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        subAgents: {},
      });
      expect(result.subAgents).toEqual({
        enabled: false,
        maxConcurrent: 3,
        maxIterations: 5,
      });
    });

    it("should accept subAgents section with custom values", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        subAgents: {
          enabled: true,
          maxConcurrent: 5,
          maxIterations: 10,
        },
      });
      expect(result.subAgents).toEqual({
        enabled: true,
        maxConcurrent: 5,
        maxIterations: 10,
      });
    });

    it("should reject non-positive subAgents.maxConcurrent", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          subAgents: { maxConcurrent: 0 },
        }),
      ).toThrow();
    });

    it("should reject non-positive subAgents.maxIterations", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          subAgents: { maxIterations: -1 },
        }),
      ).toThrow();
    });

    it("should accept mcp section with defaults", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        mcp: {},
      });
      expect(result.mcp).toEqual({
        configPath: "~/.symphony/mcp.json",
      });
    });

    it("should accept mcp section with custom configPath", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        mcp: { configPath: "/custom/mcp.json" },
      });
      expect(result.mcp).toEqual({
        configPath: "/custom/mcp.json",
      });
    });

    it("should accept context section with defaults", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        context: {},
      });
      expect(result.context).toEqual({
        compressThreshold: 80000,
        maxSize: 100000,
        keepRecentCount: 10,
      });
    });

    it("should accept context section with custom values", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        context: {
          compressThreshold: 50000,
          maxSize: 70000,
          keepRecentCount: 5,
        },
      });
      expect(result.context).toEqual({
        compressThreshold: 50000,
        maxSize: 70000,
        keepRecentCount: 5,
      });
    });

    it("should reject non-positive context.compressThreshold", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          context: { compressThreshold: 0 },
        }),
      ).toThrow();
    });

    it("should reject non-positive context.maxSize", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          context: { maxSize: -1 },
        }),
      ).toThrow();
    });

    it("should reject non-positive context.keepRecentCount", () => {
      expect(() =>
        workflowConfigSchema.parse({
          tracker: {},
          context: { keepRecentCount: 0 },
        }),
      ).toThrow();
    });

    it("should accept all extended sections together", () => {
      const result = workflowConfigSchema.parse({
        tracker: {},
        memory: { enabled: true },
        subAgents: { enabled: true, maxConcurrent: 2 },
        mcp: { configPath: "/my/mcp.json" },
        context: { compressThreshold: 60000 },
      });
      expect(result.memory?.enabled).toBe(true);
      expect(result.memory?.path).toBe("~/.symphony/memory.json");
      expect(result.subAgents?.enabled).toBe(true);
      expect(result.subAgents?.maxConcurrent).toBe(2);
      expect(result.subAgents?.maxIterations).toBe(5);
      expect(result.mcp?.configPath).toBe("/my/mcp.json");
      expect(result.context?.compressThreshold).toBe(60000);
      expect(result.context?.maxSize).toBe(100000);
    });
  });
});
