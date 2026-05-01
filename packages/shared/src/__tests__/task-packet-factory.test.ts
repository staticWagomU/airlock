import type { AmbientTask } from "../ambient-task.js";
import { describe, expect, it } from "vitest";
import { buildTaskPacketFromAmbientTask } from "../task-packet-factory.js";

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    kind: "coding",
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

  it("derives execution target when omitted", () => {
    const packet = buildTaskPacketFromAmbientTask(
      createAmbientTask({
        dispatch: {
          preferredExecution: "none",
        },
        original: {
          text: "コード修正とテストを含む長い作業".repeat(20),
          title: "コード修正",
        },
        enrichment: {
          summary: "コード修正とテストを含む長い作業",
          nextActions: ["修正", "テスト", "検証", "報告"],
          relatedLinks: ["https://example.com/task/1"],
          confidence: 0.9,
        },
      }),
      {
        repoPath: "/tmp/repo",
      },
    );

    expect(packet.executionTarget).toBe("remote");
    expect(packet.packetId).toContain("-remote");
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

  it("redacts overly long packet fields", () => {
    const packet = buildTaskPacketFromAmbientTask(createAmbientTask(), {
      repoPath: "/tmp/repo",
      title: "T".repeat(200),
      description: "D ".repeat(400),
      successCriteria: Array.from({ length: 20 }, (_, i) => `criterion ${i}`),
      relevantFacts: Array.from({ length: 20 }, (_, i) => `fact ${i}`),
      relatedLinks: Array.from({ length: 20 }, (_, i) => `https://example.com/${i}`),
    });

    expect(packet.objective.title.length).toBeLessThanOrEqual(120);
    expect(packet.objective.successCriteria.length).toBeLessThanOrEqual(12);
    expect(packet.context.relevantFacts.length).toBeLessThanOrEqual(12);
    expect(packet.context.relatedLinks.length).toBeLessThanOrEqual(12);
  });
});
