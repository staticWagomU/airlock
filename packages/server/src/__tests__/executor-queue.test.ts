import type { ExecutorResult, TaskPacket } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryExecutorQueue } from "../executor-queue.js";

function createTaskPacket(overrides: Partial<TaskPacket> = {}): TaskPacket {
  return {
    packetId: "packet-1",
    boundary: "work",
    requester: "work_crew",
    executionTarget: "remote",
    repo: { path: "/tmp/repo" },
    objective: {
      title: "Investigate repo",
      description: "Investigate files",
      successCriteria: [],
    },
    context: {
      summary: "Investigate files",
      relevantFacts: [],
      relatedLinks: [],
    },
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    permissions: {
      filesystem: "workspace_write",
      network: "limited",
      git: "branch_write",
      externalComms: "forbidden",
    },
    tools: {
      allow: ["codex"],
    },
    outputs: {
      requirePatch: true,
      requireSummary: true,
      requireTestResults: false,
    },
    provenance: {
      taskId: "ambient-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

function createExecutorResult(
  overrides: Partial<ExecutorResult> = {},
): ExecutorResult {
  return {
    packetId: "packet-1",
    boundary: "work",
    executionTarget: "remote",
    status: "succeeded",
    summary: "Done",
    verificationResults: [],
    followUps: [],
    approvalRequired: false,
    startedAt: "2026-01-01T00:00:00.000Z",
    finishedAt: "2026-01-01T00:01:00.000Z",
    ...overrides,
  };
}

describe("InMemoryExecutorQueue", () => {
  it("stores and filters task packets", () => {
    const queue = new InMemoryExecutorQueue();
    queue.enqueue(createTaskPacket({ packetId: "work-packet", boundary: "work" }));
    queue.enqueue(
      createTaskPacket({
        packetId: "private-packet",
        boundary: "private",
        requester: "private_crew",
      }),
    );

    expect(queue.listPackets()).toHaveLength(2);
    expect(queue.listPackets("work")).toHaveLength(1);
    expect(queue.listPackets("work")[0]?.packetId).toBe("work-packet");
  });

  it("stores and filters executor results", () => {
    const queue = new InMemoryExecutorQueue();
    queue.saveResult(
      createExecutorResult({ packetId: "work-result", boundary: "work" }),
    );
    queue.saveResult(
      createExecutorResult({ packetId: "private-result", boundary: "private" }),
    );

    expect(queue.listResults()).toHaveLength(2);
    expect(queue.listResults("private")).toHaveLength(1);
    expect(queue.listResults("private")[0]?.packetId).toBe("private-result");
  });
});

