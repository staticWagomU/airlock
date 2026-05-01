import type { AmbientTask } from "@airlock/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientReviewPanel } from "../AmbientReviewPanel.js";

afterEach(cleanup);

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    kind: "coding",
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

  it("calls review handlers", () => {
    const onApproveTask = vi.fn();
    const onRejectTask = vi.fn();
    const onHoldTask = vi.fn();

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
        onApproveTask={onApproveTask}
        onRejectTask={onRejectTask}
        onHoldTask={onHoldTask}
      />,
    );

    fireEvent.click(screen.getByText("Approve"));
    fireEvent.click(screen.getByText("仕事 Work"));
    fireEvent.click(screen.getAllByText("Hold")[0]!);
    fireEvent.click(screen.getAllByText("Reject")[0]!);

    expect(onApproveTask).toHaveBeenCalledWith("approval-1");
    expect(onApproveTask).toHaveBeenCalledWith("ambiguous-1", "work");
    expect(onHoldTask).toHaveBeenCalledWith("approval-1");
    expect(onRejectTask).toHaveBeenCalledWith("approval-1");
  });
});
