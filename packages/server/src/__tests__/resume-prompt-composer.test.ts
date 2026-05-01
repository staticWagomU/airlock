import type { TaskPacket } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { composeResumePrompt } from "../resume-prompt-composer.js";

describe("composeResumePrompt", () => {
  it("includes all resume context sections", () => {
    const prompt = composeResumePrompt({
      attemptHistory: [
        {
          reason: "stalled",
          runId: "run-1",
          state: "stalled",
          updatedAt: "2026-05-01T00:00:00.000Z",
        },
      ],
      boundary: "work",
      diffSummary: "M packages/server/src/file.ts",
      gitStatus: "## main\n M file.ts",
      latestRunNote: "# Run\nstatus: stalled",
      logTail: "last log line",
      stoppedReason: "No heartbeat",
      taskPacket: packet(),
      validationResult: "tests not run",
    });

    expect(prompt).toContain("## Task Packet");
    expect(prompt).toContain("packet_id: packet-1");
    expect(prompt).toContain("## Latest Run Note");
    expect(prompt).toContain("## Git Status");
    expect(prompt).toContain("## Diff Summary");
    expect(prompt).toContain("## Log Tail");
    expect(prompt).toContain("## Validation Result");
    expect(prompt).toContain("## Stopped Reason");
    expect(prompt).toContain("## Attempt History");
    expect(prompt).toContain("- run-1: stalled (stalled)");
  });

  it("does not include implicit memory or credentials", () => {
    const prompt = composeResumePrompt({
      boundary: "private",
      taskPacket: packet(),
    });

    expect(prompt).toContain("Do not assume access to Work/Private memory");
    expect(prompt).toContain("Do not send external communications");
    expect(prompt).not.toContain("ghp_secret");
    expect(prompt).not.toContain("AIRLOCK_GITHUB_TOKEN=");
  });
});

function packet(): TaskPacket {
  return {
    boundary: "work",
    context: {
      relatedLinks: [],
      relevantFacts: [],
      summary: "Context",
    },
    executionTarget: "remote",
    memoryRefs: {
      longTerm: [],
      shortTerm: [],
    },
    objective: {
      description: "Implement the task.",
      successCriteria: [],
      title: "Implement task",
    },
    outputs: {
      requirePatch: true,
      requireSummary: true,
      requireTestResults: true,
    },
    packetId: "packet-1",
    permissions: {
      externalComms: "forbidden",
      filesystem: "workspace_write",
      git: "branch_write",
      network: "limited",
    },
    provenance: {
      createdAt: "2026-05-01T00:00:00.000Z",
      taskId: "task-1",
    },
    repo: {
      branch: "agent/issue-1",
      path: "/tmp/repo",
    },
    requester: "work_crew",
    tools: {
      allow: ["codex", "shell", "tests"],
    },
  };
}
