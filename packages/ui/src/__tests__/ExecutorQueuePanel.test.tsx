import type { ExecutorResult, TaskPacket } from "@symphony/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ExecutorQueuePanel } from "../ExecutorQueuePanel.js";

afterEach(cleanup);

function createPacket(overrides: Partial<TaskPacket> = {}): TaskPacket {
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
      createdAt: "2026-01-01T00:00:00Z",
    },
    ...overrides,
  };
}

function createResult(overrides: Partial<ExecutorResult> = {}): ExecutorResult {
  return {
    packetId: "packet-1",
    boundary: "work",
    executionTarget: "remote",
    status: "succeeded",
    summary: "Done",
    verificationResults: [],
    followUps: [],
    approvalRequired: false,
    startedAt: "2026-01-01T00:00:00Z",
    finishedAt: "2026-01-01T00:01:00Z",
    ...overrides,
  };
}

describe("ExecutorQueuePanel", () => {
  it("renders packets and results", () => {
    render(
      <ExecutorQueuePanel
        packets={[createPacket()]}
        results={[createResult()]}
      />,
    );

    expect(screen.getByText("Queued Packets")).toBeDefined();
    expect(screen.getByText("Executor Results")).toBeDefined();
    expect(screen.getByText("Investigate repo")).toBeDefined();
    expect(screen.getByText("Done")).toBeDefined();
  });

  it("shows empty states", () => {
    render(<ExecutorQueuePanel packets={[]} results={[]} />);
    expect(screen.getByText("キューは空です")).toBeDefined();
    expect(screen.getByText("結果はまだありません")).toBeDefined();
  });
});
