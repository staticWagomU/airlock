import { describe, expect, it } from "vitest";
import {
  retryEntrySchema,
  runningEntrySchema,
  runtimeSnapshotSchema,
  triageResultSchema,
} from "../runtime-snapshot.js";

const ts = "2026-03-27T00:00:00Z";

const validTask = {
  id: "task-001",
  source_line: "fix auth bug @repo:my-app",
  state: "running" as const,
  mode: "ai" as const,
  repo: "my-app",
  host: "desktop",
  agent: "claude-code",
  priority: 1,
  created_at: ts,
  updated_at: ts,
  workspace: "/workspaces/my-app",
  branch: "fix/auth-bug",
  blocked_by: [],
  retry_count: 0,
  lease_token: null,
};

const validSession = {
  sessionId: "sess-001",
  threadId: "thread-001",
  turnId: "turn-001",
  workspacePath: "/workspaces/my-app",
  taskId: "task-001",
};

describe("RuntimeSnapshot", () => {
  describe("triageResultSchema", () => {
    it("should validate a complete triage result", () => {
      const result = {
        entry: {
          description: "fix bug",
          repo: "my-app",
          raw: "fix bug @repo:my-app",
        },
        suggestion: "ai",
        confidence: "high",
        reason: "Simple code change",
      };
      expect(triageResultSchema.parse(result)).toEqual(result);
    });

    it("should reject invalid confidence", () => {
      expect(() =>
        triageResultSchema.parse({
          entry: { description: "fix", raw: "fix" },
          suggestion: "ai",
          confidence: "very-high",
          reason: "test",
        }),
      ).toThrow();
    });

    it("should reject invalid suggestion", () => {
      expect(() =>
        triageResultSchema.parse({
          entry: { description: "fix", raw: "fix" },
          suggestion: "auto",
          confidence: "high",
          reason: "test",
        }),
      ).toThrow();
    });
  });

  describe("runningEntrySchema", () => {
    it("should validate a complete running entry", () => {
      const entry = {
        task: validTask,
        session: validSession,
        startedAt: ts,
      };
      expect(runningEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should reject invalid startedAt", () => {
      expect(() =>
        runningEntrySchema.parse({
          task: validTask,
          session: validSession,
          startedAt: "not-a-date",
        }),
      ).toThrow();
    });

    it("should reject missing session", () => {
      expect(() =>
        runningEntrySchema.parse({
          task: validTask,
          startedAt: ts,
        }),
      ).toThrow();
    });
  });

  describe("retryEntrySchema", () => {
    it("should validate a complete retry entry", () => {
      const entry = {
        taskId: "task-001",
        attempt: 1,
        dueAt: ts,
        error: "Agent timeout",
      };
      expect(retryEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should accept null error", () => {
      const entry = {
        taskId: "task-001",
        attempt: 1,
        dueAt: ts,
        error: null,
      };
      expect(retryEntrySchema.parse(entry)).toEqual(entry);
    });

    it("should reject non-positive attempt", () => {
      expect(() =>
        retryEntrySchema.parse({
          taskId: "task-001",
          attempt: 0,
          dueAt: ts,
          error: null,
        }),
      ).toThrow();
    });
  });

  describe("runtimeSnapshotSchema", () => {
    it("should validate a complete snapshot", () => {
      const snapshot = {
        pollIntervalMs: 5000,
        maxConcurrentAgents: 10,
        running: {
          "task-001": {
            task: validTask,
            session: validSession,
            startedAt: ts,
          },
        },
        claimed: ["task-002"],
        retryAttempts: {
          "task-003": {
            taskId: "task-003",
            attempt: 2,
            dueAt: ts,
            error: "timeout",
          },
        },
        pendingTriage: [{ description: "new task", raw: "new task" }],
        awaitingDecision: [
          {
            entry: { description: "decide", raw: "decide" },
            suggestion: "ai",
            confidence: "medium",
            reason: "Unclear complexity",
          },
        ],
        tokenTotals: { input: 1000, output: 500, total: 1500 },
        timestamp: ts,
      };
      const result = runtimeSnapshotSchema.parse(snapshot);
      expect(result.pollIntervalMs).toBe(5000);
      expect(Object.keys(result.running)).toHaveLength(1);
    });

    it("should validate an empty snapshot", () => {
      const snapshot = {
        pollIntervalMs: 5000,
        maxConcurrentAgents: 10,
        running: {},
        claimed: [],
        retryAttempts: {},
        pendingTriage: [],
        awaitingDecision: [],
        tokenTotals: { input: 0, output: 0, total: 0 },
        timestamp: ts,
      };
      expect(runtimeSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    });

    it("should reject non-positive pollIntervalMs", () => {
      expect(() =>
        runtimeSnapshotSchema.parse({
          pollIntervalMs: 0,
          maxConcurrentAgents: 10,
          running: {},
          claimed: [],
          retryAttempts: {},
          pendingTriage: [],
          awaitingDecision: [],
          tokenTotals: { input: 0, output: 0, total: 0 },
          timestamp: ts,
        }),
      ).toThrow();
    });

    it("should reject missing required fields", () => {
      expect(() => runtimeSnapshotSchema.parse({})).toThrow();
    });
  });
});
