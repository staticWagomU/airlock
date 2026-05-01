import type {
  Executor,
  ExecutorLogChunk,
  ExecutorRunHandle,
  ExecutorRunStatus,
  ExecutorStartRequest,
  TaskPacket,
} from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { ExecutorDispatchService } from "../executor-dispatch-service.js";
import { ExecutorRegistry } from "../executor-registry.js";

describe("ExecutorDispatchService", () => {
  it("dispatches a task packet through the explicitly selected executor kind", async () => {
    const seen: ExecutorStartRequest[] = [];
    const registry = new ExecutorRegistry();
    registry.register({
      allowedBoundaries: ["private"],
      executor: mockExecutor("ssh-pc", seen),
    });

    const service = new ExecutorDispatchService({ registry });
    const result = await service.dispatch({
      executorKind: "ssh-pc",
      limits: { maxTurns: 40, stallTimeoutMs: 0, timeoutMs: 1000 },
      packet: packet(),
      runId: "run_1",
      workspacePolicy: "fresh",
    });

    expect(result).toEqual({
      handle: { executorRunHandle: "handle://run_1", runId: "run_1" },
      ok: true,
    });
    expect(seen[0]).toMatchObject({
      boundary: "private",
      branch: "agent/issue-123",
      repo: "git@github.com:staticWagomU/airlock.git",
      runId: "run_1",
      taskId: "task_1",
    });
  });

  it("returns blocked reason when the executor is not registered", async () => {
    const service = new ExecutorDispatchService({
      registry: new ExecutorRegistry(),
    });

    const result = await service.dispatch({
      executorKind: "sprites",
      limits: { maxTurns: 1, stallTimeoutMs: 0, timeoutMs: 1 },
      packet: packet(),
      runId: "run_1",
      workspacePolicy: "reuse",
    });

    expect(result).toEqual({
      ok: false,
      reason: "executor not registered: sprites",
    });
  });
});

function mockExecutor(
  kind: Executor["kind"],
  seen: ExecutorStartRequest[],
): Executor {
  return {
    kind,
    async logs(): Promise<ExecutorLogChunk> {
      return { cursor: "0", entries: [] };
    },
    async resume(): Promise<void> {},
    async start(request: ExecutorStartRequest): Promise<ExecutorRunHandle> {
      seen.push(request);
      return {
        executorRunHandle: `handle://${request.runId}`,
        runId: request.runId,
      };
    },
    async status(): Promise<ExecutorRunStatus> {
      return { state: "running" };
    },
    async stop(): Promise<void> {},
  };
}

function packet(): TaskPacket {
  return {
    boundary: "private",
    context: {
      relatedLinks: [],
      relevantFacts: [],
      summary: "Context",
    },
    executionTarget: "remote",
    memoryRefs: { longTerm: [], shortTerm: [] },
    objective: {
      description: "Fix it",
      successCriteria: [],
      title: "Fix bug",
    },
    outputs: {
      requirePatch: true,
      requireSummary: true,
      requireTestResults: true,
    },
    packetId: "packet_1",
    permissions: {
      externalComms: "forbidden",
      filesystem: "workspace_write",
      git: "branch_write",
      network: "limited",
    },
    provenance: {
      createdAt: "2026-05-01T12:00:00.000Z",
      taskId: "task_1",
    },
    repo: {
      branch: "agent/issue-123",
      path: "git@github.com:staticWagomU/airlock.git",
    },
    requester: "private_crew",
    tools: { allow: ["codex", "shell", "tests"] },
  };
}
