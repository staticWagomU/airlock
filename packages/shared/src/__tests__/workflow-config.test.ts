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
});
