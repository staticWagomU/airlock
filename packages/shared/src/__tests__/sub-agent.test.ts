import { describe, expect, it } from "vitest";
import { subAgentTaskSchema, subAgentTaskStatusSchema } from "../sub-agent.js";

describe("SubAgent schemas", () => {
  describe("subAgentTaskStatusSchema", () => {
    it("should accept all valid statuses", () => {
      for (const status of ["running", "completed", "failed"]) {
        expect(subAgentTaskStatusSchema.parse(status)).toBe(status);
      }
    });

    it("should reject invalid status", () => {
      expect(() => subAgentTaskStatusSchema.parse("pending")).toThrow();
    });
  });

  describe("subAgentTaskSchema", () => {
    const validTask = {
      id: "sa-1",
      parentTaskId: "task-001",
      prompt: "Fix the bug in auth module",
      status: "running" as const,
      startedAt: "2026-03-27T00:00:00Z",
    };

    it("should validate a minimal valid task", () => {
      expect(subAgentTaskSchema.parse(validTask)).toEqual(validTask);
    });

    it("should validate a complete task with all optional fields", () => {
      const complete = {
        ...validTask,
        status: "completed" as const,
        result: "Bug fixed successfully",
        completedAt: "2026-03-27T01:00:00Z",
      };
      expect(subAgentTaskSchema.parse(complete)).toEqual(complete);
    });

    it("should validate a failed task with error", () => {
      const failed = {
        ...validTask,
        status: "failed" as const,
        error: "Compilation error in module",
        completedAt: "2026-03-27T00:30:00Z",
      };
      expect(subAgentTaskSchema.parse(failed)).toEqual(failed);
    });

    it("should accept multi-digit sequence ids", () => {
      const task = { ...validTask, id: "sa-123" };
      expect(subAgentTaskSchema.parse(task).id).toBe("sa-123");
    });

    it("should reject invalid id format - missing prefix", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, id: "task-1" }),
      ).toThrow();
    });

    it("should reject invalid id format - non-numeric suffix", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, id: "sa-abc" }),
      ).toThrow();
    });

    it("should reject empty id", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, id: "" }),
      ).toThrow();
    });

    it("should reject empty parentTaskId", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, parentTaskId: "" }),
      ).toThrow();
    });

    it("should reject empty prompt", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, prompt: "" }),
      ).toThrow();
    });

    it("should reject invalid startedAt timestamp", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, startedAt: "not-a-date" }),
      ).toThrow();
    });

    it("should reject invalid completedAt timestamp", () => {
      expect(() =>
        subAgentTaskSchema.parse({
          ...validTask,
          completedAt: "not-a-date",
        }),
      ).toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => subAgentTaskSchema.parse({})).toThrow();
    });

    it("should reject invalid status", () => {
      expect(() =>
        subAgentTaskSchema.parse({ ...validTask, status: "pending" }),
      ).toThrow();
    });
  });
});
