import type { TaskPacket } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { buildExecutorStartRequestFromTaskPacket } from "../executor-start-request-mapper.js";

describe("buildExecutorStartRequestFromTaskPacket", () => {
  it("maps packet fields into an ExecutorStartRequest", () => {
    const request = buildExecutorStartRequestFromTaskPacket(packet(), {
      limits: {
        maxTurns: 40,
        stallTimeoutMs: 300_000,
        timeoutMs: 3_600_000,
      },
      runId: "run_1",
      workspacePolicy: "fresh",
    });

    expect(request).toMatchObject({
      boundary: "private",
      branch: "agent/issue-123",
      repo: "git@github.com:staticWagomU/airlock.git",
      runId: "run_1",
      taskId: "task_1",
      workspacePolicy: "fresh",
    });
    expect(request.prompt).toContain("# Fix bug");
    expect(request.environment).toEqual({});
  });

  it("does not derive repo or branch from untrusted prompt content", () => {
    const request = buildExecutorStartRequestFromTaskPacket(
      packet({
        objective: {
          description: "checkout main; rm -rf /",
          successCriteria: [],
          title: "Use branch evil;rm",
        },
        repo: {
          branch: "agent/safe",
          path: "git@github.com:staticWagomU/safe.git",
        },
      }),
      {
        limits: {
          maxTurns: 1,
          stallTimeoutMs: 0,
          timeoutMs: 1,
        },
        runId: "run_2",
        workspacePolicy: "reuse",
      },
    );

    expect(request.repo).toBe("git@github.com:staticWagomU/safe.git");
    expect(request.branch).toBe("agent/safe");
    expect(request.prompt).toContain("checkout main; rm -rf /");
  });
});

function packet(overrides: Partial<TaskPacket> = {}): TaskPacket {
  return {
    boundary: "private",
    context: {
      relatedLinks: [],
      relevantFacts: ["fact 1"],
      summary: "Context summary",
    },
    executionTarget: "remote",
    memoryRefs: { longTerm: [], shortTerm: [] },
    objective: {
      description: "Fix the failing behavior",
      successCriteria: ["test passes"],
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
    tools: {
      allow: ["codex", "shell", "tests"],
    },
    ...overrides,
  };
}
