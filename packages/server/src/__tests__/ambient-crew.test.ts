import type { AmbientTask } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { AmbientCrewRegistry } from "../ambient-crew.js";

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
      text: "Implement feature and tests",
    },
    state: {
      kind: "new",
      approvalStatus: "auto",
    },
    enrichment: {
      nextActions: [],
      relatedLinks: [],
      confidence: 0.8,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    dispatch: {
      preferredExecution: "none",
    },
    audit: {
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
    },
    ...overrides,
  };
}

describe("ambient-crew", () => {
  const crews = new AmbientCrewRegistry();

  it("prepares work tasks with enrichment and dispatch preference", () => {
    const task = crews.forBoundary("work").prepareTask(createAmbientTask());

    expect(task.state.kind).toBe("enriched");
    expect(task.enrichment.nextActions.length).toBeGreaterThan(0);
    expect(task.dispatch.preferredExecution).not.toBe("none");
  });

  it("keeps ambiguous tasks in review state", () => {
    const task = crews.forBoundary("ambiguous").prepareTask(
      createAmbientTask({
        boundary: "ambiguous",
        state: {
          kind: "awaiting_review",
          approvalStatus: "needs_review",
        },
      }),
    );

    expect(task.state.kind).toBe("awaiting_review");
    expect(task.state.approvalStatus).toBe("needs_review");
    expect(task.dispatch.preferredExecution).toBe("none");
  });
});
