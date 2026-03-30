import { describe, expect, it } from "vitest";
import {
  approveRequestSchema,
  cancelRequestSchema,
  errorResponseSchema,
  reassignRequestSchema,
  rejectRequestSchema,
  retryRequestSchema,
  taskDetailResponseSchema,
  taskListResponseSchema,
} from "../api-types.js";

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

describe("API Types", () => {
  describe("taskListResponseSchema", () => {
    it("should validate a list with tasks", () => {
      const result = taskListResponseSchema.parse({ tasks: [validTask] });
      expect(result.tasks).toHaveLength(1);
    });

    it("should validate an empty task list", () => {
      const result = taskListResponseSchema.parse({ tasks: [] });
      expect(result.tasks).toHaveLength(0);
    });

    it("should reject missing tasks field", () => {
      expect(() => taskListResponseSchema.parse({})).toThrow();
    });
  });

  describe("taskDetailResponseSchema", () => {
    it("should validate a task detail response", () => {
      const result = taskDetailResponseSchema.parse({ task: validTask });
      expect(result.task.id).toBe("task-001");
    });

    it("should reject invalid task", () => {
      expect(() =>
        taskDetailResponseSchema.parse({ task: { id: "only-id" } }),
      ).toThrow();
    });

    it("should reject missing task field", () => {
      expect(() => taskDetailResponseSchema.parse({})).toThrow();
    });
  });

  describe("approveRequestSchema", () => {
    it("should validate with mode ai", () => {
      expect(approveRequestSchema.parse({ mode: "ai" })).toEqual({
        mode: "ai",
      });
    });

    it("should validate without mode", () => {
      expect(approveRequestSchema.parse({})).toEqual({});
    });

    it("should reject invalid mode", () => {
      expect(() => approveRequestSchema.parse({ mode: "human" })).toThrow();
    });
  });

  describe("rejectRequestSchema", () => {
    it("should validate with mode human", () => {
      expect(rejectRequestSchema.parse({ mode: "human" })).toEqual({
        mode: "human",
      });
    });

    it("should validate without mode", () => {
      expect(rejectRequestSchema.parse({})).toEqual({});
    });

    it("should reject invalid mode", () => {
      expect(() => rejectRequestSchema.parse({ mode: "ai" })).toThrow();
    });
  });

  describe("cancelRequestSchema", () => {
    it("should validate with reason", () => {
      const result = cancelRequestSchema.parse({ reason: "no longer needed" });
      expect(result.reason).toBe("no longer needed");
    });

    it("should validate without reason", () => {
      expect(cancelRequestSchema.parse({})).toEqual({});
    });

    it("should reject non-string reason", () => {
      expect(() => cancelRequestSchema.parse({ reason: 123 })).toThrow();
    });
  });

  describe("retryRequestSchema", () => {
    it("should validate with force true", () => {
      expect(retryRequestSchema.parse({ force: true })).toEqual({
        force: true,
      });
    });

    it("should validate without force", () => {
      expect(retryRequestSchema.parse({})).toEqual({});
    });

    it("should reject non-boolean force", () => {
      expect(() => retryRequestSchema.parse({ force: "yes" })).toThrow();
    });
  });

  describe("reassignRequestSchema", () => {
    it("should validate with mode ai", () => {
      expect(reassignRequestSchema.parse({ mode: "ai" })).toEqual({
        mode: "ai",
      });
    });

    it("should validate with mode human", () => {
      expect(reassignRequestSchema.parse({ mode: "human" })).toEqual({
        mode: "human",
      });
    });

    it("should reject missing mode", () => {
      expect(() => reassignRequestSchema.parse({})).toThrow();
    });

    it("should reject invalid mode", () => {
      expect(() => reassignRequestSchema.parse({ mode: "bot" })).toThrow();
    });
  });

  describe("errorResponseSchema", () => {
    it("should validate with error and details", () => {
      const result = errorResponseSchema.parse({
        error: "Not found",
        details: "Task not found",
      });
      expect(result.error).toBe("Not found");
      expect(result.details).toBe("Task not found");
    });

    it("should validate with error only", () => {
      const result = errorResponseSchema.parse({ error: "Server error" });
      expect(result.error).toBe("Server error");
    });

    it("should reject missing error field", () => {
      expect(() => errorResponseSchema.parse({})).toThrow();
    });
  });
});
