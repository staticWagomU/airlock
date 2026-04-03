import type { AmbientTask } from "@symphony/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AmbientReviewPanel } from "../AmbientReviewPanel.js";

afterEach(cleanup);

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-01-01T00:00:00Z",
    },
    original: {
      text: "Reply draft",
      title: "Reply draft",
    },
    state: {
      kind: "enriched",
      approvalStatus: "needs_review",
    },
    enrichment: {
      summary: "Prepare a reply",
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
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    ...overrides,
  };
}

describe("AmbientReviewPanel", () => {
  it("renders approval and ambiguous queues", () => {
    render(
      <AmbientReviewPanel
        approvalQueue={[createAmbientTask({ id: "approval-1" })]}
        ambiguousQueue={[
          createAmbientTask({
            id: "ambiguous-1",
            boundary: "ambiguous",
            state: { kind: "awaiting_review", approvalStatus: "needs_review" },
          }),
        ]}
      />,
    );

    expect(screen.getByText("Approval Queue")).toBeDefined();
    expect(screen.getByText("Ambiguous Queue")).toBeDefined();
    expect(screen.getAllByText("Reply draft")).toHaveLength(2);
  });

  it("shows empty states", () => {
    render(<AmbientReviewPanel approvalQueue={[]} ambiguousQueue={[]} />);
    expect(screen.getAllByText("現在は空です")).toHaveLength(2);
  });
});
