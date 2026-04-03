import type { AmbientTask } from "../ambient-task.js";
import { describe, expect, it } from "vitest";
import { buildTaskPacketFromAmbientTask } from "../task-packet-factory.js";

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-04-03T00:00:00Z",
    },
    original: {
      text: "Investigate repository layout",
      title: "Investigate repository layout",
    },
    state: {
      kind: "enriched",
      approvalStatus: "auto",
    },
    enrichment: {
      summary: "Investigate relevant repository files",
      nextActions: [],
      relatedLinks: ["https://example.com/task/1"],
      confidence: 0.8,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: ["stm-1"],
      longTerm: ["ltm-1"],
    },
    dispatch: {
      preferredExecution: "remote",
    },
    audit: {
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
    },
    ...overrides,
  };
}

describe("buildTaskPacketFromAmbientTask", () => {
  it("builds a task packet from a non-ambiguous task", () => {
    const packet = buildTaskPacketFromAmbientTask(createAmbientTask(), {
      executionTarget: "remote",
      repoPath: "/tmp/repo",
      branch: "feature/ambient",
    });

    expect(packet.boundary).toBe("work");
    expect(packet.requester).toBe("work_crew");
    expect(packet.repo.path).toBe("/tmp/repo");
    expect(packet.outputs.requirePatch).toBe(true);
  });

  it("uses explicit override values", () => {
    const packet = buildTaskPacketFromAmbientTask(
      createAmbientTask({ boundary: "private" }),
      {
        executionTarget: "local",
        repoPath: "/tmp/private-repo",
        title: "Custom title",
        description: "Custom description",
        successCriteria: ["criterion"],
        relevantFacts: ["fact"],
        allowedTools: ["claude_code"],
        requirePatch: false,
      },
    );

    expect(packet.requester).toBe("private_crew");
    expect(packet.objective.title).toBe("Custom title");
    expect(packet.context.relevantFacts).toEqual(["fact"]);
    expect(packet.tools.allow).toEqual(["claude_code"]);
    expect(packet.outputs.requirePatch).toBe(false);
  });

  it("rejects ambiguous tasks", () => {
    expect(() =>
      buildTaskPacketFromAmbientTask(
        createAmbientTask({ boundary: "ambiguous" }),
        {
          executionTarget: "remote",
          repoPath: "/tmp/repo",
        },
      ),
    ).toThrow("Ambiguous tasks cannot be converted");
  });
});
