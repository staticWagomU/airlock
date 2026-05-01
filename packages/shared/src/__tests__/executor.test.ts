import { describe, expect, expectTypeOf, it } from "vitest";
import {
  EXECUTOR_KINDS,
  type Executor,
  type ExecutorKind,
  type ExecutorLogChunk,
  type ExecutorRunHandle,
  type ExecutorRunStatus,
  type ExecutorStartRequest,
  executorKindSchema,
  executorLogChunkSchema,
  executorRunHandleSchema,
  executorRunStatusSchema,
  executorStartRequestSchema,
} from "../executor.js";

const baseStartRequest = {
  taskId: "task-1",
  runId: "run-1",
  boundary: "private" as const,
  repo: "staticWagomU/meet-jerky",
  workspacePolicy: "reuse" as const,
  prompt: "investigate failing test",
  environment: { CODEX_HOME: "/tmp/codex" },
  limits: {
    timeoutMs: 30 * 60 * 1000,
    stallTimeoutMs: 5 * 60 * 1000,
    maxTurns: 40,
  },
};

describe("Executor types", () => {
  describe("EXECUTOR_KINDS", () => {
    it("contains all 5 kinds from design §6", () => {
      const expected = [
        "local-process",
        "local-tmux",
        "ssh-pc",
        "exe-dev",
        "sprites",
      ] as const;
      expect(EXECUTOR_KINDS).toHaveLength(5);
      for (const kind of expected) {
        expect(EXECUTOR_KINDS).toContain(kind);
      }
    });

    it("executorKindSchema accepts every defined kind", () => {
      for (const kind of EXECUTOR_KINDS) {
        expect(executorKindSchema.parse(kind)).toBe(kind);
      }
    });

    it("executorKindSchema rejects unknown kind", () => {
      expect(() => executorKindSchema.parse("docker")).toThrow();
    });
  });

  describe("executorStartRequestSchema", () => {
    it("accepts a complete request", () => {
      const result = executorStartRequestSchema.parse(baseStartRequest);
      expect(result.taskId).toBe(baseStartRequest.taskId);
      expect(result.runId).toBe(baseStartRequest.runId);
      expect(result.workspacePolicy).toBe("reuse");
      expect(result.limits.maxTurns).toBe(40);
    });

    it("accepts optional branch", () => {
      const result = executorStartRequestSchema.parse({
        ...baseStartRequest,
        branch: "agent/issue-9",
      });
      expect(result.branch).toBe("agent/issue-9");
    });

    it("rejects missing taskId", () => {
      const { taskId: _t, ...rest } = baseStartRequest;
      expect(() => executorStartRequestSchema.parse(rest)).toThrow();
    });

    it("rejects missing runId", () => {
      const { runId: _r, ...rest } = baseStartRequest;
      expect(() => executorStartRequestSchema.parse(rest)).toThrow();
    });

    it("rejects missing repo", () => {
      const { repo: _re, ...rest } = baseStartRequest;
      expect(() => executorStartRequestSchema.parse(rest)).toThrow();
    });

    it("rejects missing prompt", () => {
      const { prompt: _p, ...rest } = baseStartRequest;
      expect(() => executorStartRequestSchema.parse(rest)).toThrow();
    });

    it("rejects missing environment", () => {
      const { environment: _e, ...rest } = baseStartRequest;
      expect(() => executorStartRequestSchema.parse(rest)).toThrow();
    });

    it("rejects workspacePolicy outside {reuse, fresh}", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          workspacePolicy: "ephemeral",
        }),
      ).toThrow();
    });

    it("accepts both workspacePolicy values", () => {
      for (const policy of ["reuse", "fresh"] as const) {
        const result = executorStartRequestSchema.parse({
          ...baseStartRequest,
          workspacePolicy: policy,
        });
        expect(result.workspacePolicy).toBe(policy);
      }
    });

    it("rejects missing limits.timeoutMs", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          limits: { stallTimeoutMs: 1000, maxTurns: 10 },
        }),
      ).toThrow();
    });

    it("rejects missing limits.stallTimeoutMs", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          limits: { timeoutMs: 1000, maxTurns: 10 },
        }),
      ).toThrow();
    });

    it("rejects missing limits.maxTurns", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          limits: { timeoutMs: 1000, stallTimeoutMs: 500 },
        }),
      ).toThrow();
    });

    it("rejects negative timeouts", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          limits: { timeoutMs: -1, stallTimeoutMs: 1, maxTurns: 1 },
        }),
      ).toThrow();
    });

    it("rejects timeoutMs = 0 (would be treated as disabled by adapters)", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          limits: { timeoutMs: 0, stallTimeoutMs: 0, maxTurns: 1 },
        }),
      ).toThrow();
    });

    it("rejects maxTurns = 0 (cannot make progress)", () => {
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          limits: { timeoutMs: 1, stallTimeoutMs: 0, maxTurns: 0 },
        }),
      ).toThrow();
    });

    it("accepts stallTimeoutMs = 0 (intentional disable per design §8.2)", () => {
      const result = executorStartRequestSchema.parse({
        ...baseStartRequest,
        limits: { timeoutMs: 1000, stallTimeoutMs: 0, maxTurns: 1 },
      });
      expect(result.limits.stallTimeoutMs).toBe(0);
    });

    it("requires boundary (defense-in-depth for Work/Private separation)", () => {
      const { boundary: _b, ...rest } = baseStartRequest;
      expect(() => executorStartRequestSchema.parse(rest)).toThrow();
    });

    it("accepts work and private boundaries", () => {
      for (const b of ["work", "private"] as const) {
        const result = executorStartRequestSchema.parse({
          ...baseStartRequest,
          boundary: b,
        });
        expect(result.boundary).toBe(b);
      }
    });

    it("rejects ambiguous boundary (must be classified before dispatch)", () => {
      // 既存 invariant: task-packet-factory.ts も ambiguous を throw する。
      expect(() =>
        executorStartRequestSchema.parse({
          ...baseStartRequest,
          boundary: "ambiguous",
        }),
      ).toThrow();
    });
  });

  describe("ExecutorRunHandle / Status / LogChunk schemas", () => {
    it("ExecutorRunHandle requires runId and executorRunHandle", () => {
      const result = executorRunHandleSchema.parse({
        runId: "run-1",
        executorRunHandle: "ssh://mac-mini/sessions/42",
      });
      expect(result.runId).toBe("run-1");
    });

    it("ExecutorRunStatus requires state and accepts optional fields", () => {
      const result = executorRunStatusSchema.parse({
        state: "running",
        lastHeartbeatAt: "2026-05-01T12:00:00.000Z",
      });
      expect(result.state).toBe("running");
      expect(result.lastHeartbeatAt).toBe("2026-05-01T12:00:00.000Z");
    });

    it("ExecutorRunStatus rejects unknown state (uses RUN_STATES)", () => {
      expect(() =>
        executorRunStatusSchema.parse({ state: "unknown_state" }),
      ).toThrow();
    });

    it("ExecutorLogChunk requires cursor and entries", () => {
      const result = executorLogChunkSchema.parse({
        cursor: "cursor-1",
        entries: [
          {
            timestamp: "2026-05-01T12:00:00.000Z",
            message: "starting",
          },
        ],
      });
      expect(result.entries).toHaveLength(1);
    });
  });

  describe("Executor interface contract", () => {
    it("a mock implementation satisfies the interface", () => {
      const mock: Executor = {
        kind: "ssh-pc",
        async start(_req: ExecutorStartRequest): Promise<ExecutorRunHandle> {
          return { runId: _req.runId, executorRunHandle: "h" };
        },
        async status(_runId: string): Promise<ExecutorRunStatus> {
          return { state: "queued" };
        },
        async logs(
          _runId: string,
          _cursor?: string,
        ): Promise<ExecutorLogChunk> {
          return { cursor: "0", entries: [] };
        },
        async resume(_runId: string, _prompt: string): Promise<void> {},
        async stop(_runId: string, _reason: string): Promise<void> {},
      };

      expectTypeOf(mock.kind).toEqualTypeOf<ExecutorKind>();
      expectTypeOf(mock.start).toBeFunction();
      expect(mock.kind).toBe("ssh-pc");
    });
  });
});
