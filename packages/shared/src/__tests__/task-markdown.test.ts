import { describe, expect, it } from "vitest";
import { taskMarkdownSchema } from "../task-markdown.js";

const validTask = {
  id: "task-001",
  source_line: "fix auth bug @repo:my-app",
  state: "pending_triage" as const,
  mode: "ai" as const,
  repo: "my-app",
  host: "desktop",
  agent: "claude-code",
  priority: 1,
  created_at: "2026-03-27T00:00:00Z",
  updated_at: "2026-03-27T00:00:00Z",
  workspace: "/workspaces/my-app",
  branch: "fix/auth-bug",
  blocked_by: [],
  retry_count: 0,
  lease_token: null,
};

describe("TaskMarkdown", () => {
  describe("taskMarkdownSchema", () => {
    it("should validate a complete valid task", () => {
      const result = taskMarkdownSchema.parse(validTask);
      expect(result).toEqual(validTask);
    });

    it("should accept all valid task states", () => {
      const states = [
        "pending_triage",
        "awaiting_decision",
        "unclaimed",
        "claimed",
        "running",
        "retry_queued",
        "review",
        "done",
        "cancelled",
      ] as const;
      for (const state of states) {
        expect(() =>
          taskMarkdownSchema.parse({ ...validTask, state }),
        ).not.toThrow();
      }
    });

    it("should accept both ai and human modes", () => {
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, mode: "ai" }),
      ).not.toThrow();
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, mode: "human" }),
      ).not.toThrow();
    });

    it("should accept lease_token as string or null", () => {
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, lease_token: "abc-123" }),
      ).not.toThrow();
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, lease_token: null }),
      ).not.toThrow();
    });

    it("should accept blocked_by as array of strings", () => {
      expect(() =>
        taskMarkdownSchema.parse({
          ...validTask,
          blocked_by: ["task-002", "task-003"],
        }),
      ).not.toThrow();
    });

    it("should reject invalid state", () => {
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, state: "invalid" }),
      ).toThrow();
    });

    it("should reject invalid mode", () => {
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, mode: "auto" }),
      ).toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => taskMarkdownSchema.parse({})).toThrow();
      expect(() => taskMarkdownSchema.parse({ id: "task-001" })).toThrow();
    });

    it("should reject negative retry_count", () => {
      expect(() =>
        taskMarkdownSchema.parse({ ...validTask, retry_count: -1 }),
      ).toThrow();
    });

    it("should reject invalid datetime format", () => {
      expect(() =>
        taskMarkdownSchema.parse({
          ...validTask,
          created_at: "not-a-date",
        }),
      ).toThrow();
    });
  });
});
