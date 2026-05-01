import type { AmbientTask, Run } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { buildAmbientLinks } from "../ambient-links.js";

describe("buildAmbientLinks", () => {
  it("builds source, related, PR, run, and branch links", () => {
    const links = buildAmbientLinks({
      runs: [
        run({
          branch: "agent/issue-1",
          executorRunHandle: "ssh-pc://mac/run-1",
        }),
      ],
      task: task({
        enrichment: {
          ...task().enrichment,
          relatedLinks: [
            "https://github.com/staticWagomU/airlock/pull/1",
            "obsidian://open?vault=Airlock&file=Run",
          ],
        },
        original: {
          rawPayloadRef: "https://github.com/staticWagomU/airlock/issues/1",
          text: "Task",
        },
      }),
    });

    expect(links.map((link) => link.kind)).toEqual([
      "source",
      "pr",
      "obsidian",
      "run",
      "workspace",
    ]);
  });

  it("does not expose non-link payload refs", () => {
    const links = buildAmbientLinks({
      task: task({
        original: {
          rawPayloadRef: "raw secret body",
          text: "Task",
        },
      }),
    });

    expect(links).toEqual([]);
  });
});

function task(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    audit: {
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    },
    boundary: "work",
    dispatch: { preferredExecution: "none" },
    enrichment: {
      confidence: 0.8,
      nextActions: [],
      relatedLinks: [],
    },
    evidence: [],
    id: "ambient-1",
    kind: "coding",
    memoryRefs: {
      longTerm: [],
      shortTerm: [],
    },
    original: { text: "Task" },
    source: {
      capturedAt: "2026-05-01T00:00:00.000Z",
      kind: "manual",
      sourceId: "manual:1",
    },
    state: {
      approvalStatus: "auto",
      kind: "enriched",
    },
    ...overrides,
  };
}

function run(overrides: Partial<Run> = {}): Run {
  return {
    runId: "run-1",
    startedAt: "2026-05-01T00:00:00.000Z",
    state: "running",
    taskId: "ambient-1",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}
