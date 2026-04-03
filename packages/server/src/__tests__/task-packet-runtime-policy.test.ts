import type { TaskPacket } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import {
  selectTaskAgentFromPacket,
  validateTaskPacketAgainstRuntime,
} from "../task-packet-runtime-policy.js";

function createPacket(overrides: Partial<TaskPacket> = {}): TaskPacket {
  return {
    packetId: "packet-1",
    boundary: "work",
    requester: "work_crew",
    executionTarget: "remote",
    repo: { path: "/tmp/repo" },
    objective: {
      title: "Investigate",
      description: "Investigate",
      successCriteria: [],
    },
    context: {
      summary: "Investigate",
      relevantFacts: [],
      relatedLinks: [],
    },
    memoryRefs: { shortTerm: [], longTerm: [] },
    permissions: {
      filesystem: "workspace_write",
      network: "limited",
      git: "branch_write",
      externalComms: "forbidden",
    },
    tools: { allow: ["codex"] },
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

describe("task-packet-runtime-policy", () => {
  it("flags mismatched runtime runner permissions", () => {
    const issues = validateTaskPacketAgainstRuntime({
      packet: createPacket(),
      agentRunnerType: "claude-code",
    });
    expect(issues.length).toBeGreaterThan(0);
  });

  it("selects task agent from allowed tools", () => {
    expect(selectTaskAgentFromPacket(createPacket())).toBe("codex");
    expect(
      selectTaskAgentFromPacket(createPacket({ tools: { allow: ["claude_code"] } })),
    ).toBe("claude-code");
  });
});
