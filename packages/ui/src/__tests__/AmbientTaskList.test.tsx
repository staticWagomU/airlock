import type { AmbientTask } from "@airlock/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientTaskList } from "../AmbientTaskList.js";

afterEach(cleanup);

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-task-1",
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
      summary: "Prepare a reply draft",
      nextActions: ["Check thread"],
      relatedLinks: [],
      confidence: 0.8,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    dispatch: {
      preferredExecution: "local",
    },
    audit: {
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    ...overrides,
  };
}

describe("AmbientTaskList", () => {
  it("renders ambient tasks", () => {
    render(
      <AmbientTaskList
        tasks={[createAmbientTask()]}
        selectedBoundary="work"
        onBoundaryChange={() => {}}
      />,
    );

    expect(screen.getByText("Reply draft")).toBeDefined();
    expect(screen.getByText("Prepare a reply draft")).toBeDefined();
  });

  it("shows empty state", () => {
    render(
      <AmbientTaskList
        tasks={[]}
        selectedBoundary="work"
        onBoundaryChange={() => {}}
      />,
    );

    expect(screen.getByText("ambient task はまだありません")).toBeDefined();
  });

  it("calls onBoundaryChange", () => {
    const onBoundaryChange = vi.fn();
    render(
      <AmbientTaskList
        tasks={[createAmbientTask()]}
        selectedBoundary="work"
        onBoundaryChange={onBoundaryChange}
      />,
    );

    fireEvent.click(screen.getByText("Private"));
    expect(onBoundaryChange).toHaveBeenCalledWith("private");
  });
});

