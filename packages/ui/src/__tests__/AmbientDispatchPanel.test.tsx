import type { AmbientTask } from "@airlock/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientDispatchPanel } from "../AmbientDispatchPanel.js";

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
      summary: "Prepare a reply draft",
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
      preferredExecution: "remote",
    },
    audit: {
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    ...overrides,
  };
}

describe("AmbientDispatchPanel", () => {
  it("submits dispatch action", () => {
    const onDispatch = vi.fn();
    render(
      <AmbientDispatchPanel
        tasks={[createAmbientTask()]}
        selectedTaskId="ambient-1"
        repoPath="/tmp/repo"
        branch="feature/ambient"
        title="Reply draft"
        description="Prepare a reply"
        successCriteria=""
        relevantFacts=""
        relatedLinks=""
        executionTarget="remote"
        onSelectTask={() => {}}
        onRepoPathChange={() => {}}
        onBranchChange={() => {}}
        onTitleChange={() => {}}
        onDescriptionChange={() => {}}
        onSuccessCriteriaChange={() => {}}
        onRelevantFactsChange={() => {}}
        onRelatedLinksChange={() => {}}
        onExecutionTargetChange={() => {}}
        onDispatch={onDispatch}
      />,
    );

    fireEvent.click(screen.getByText("Queue Packet"));
    expect(onDispatch).toHaveBeenCalled();
  });

  it("shows warning for ambiguous tasks", () => {
    render(
      <AmbientDispatchPanel
        tasks={[createAmbientTask({ boundary: "ambiguous" })]}
        selectedTaskId="ambient-1"
        repoPath="/tmp/repo"
        branch=""
        title=""
        description=""
        successCriteria=""
        relevantFacts=""
        relatedLinks=""
        executionTarget="remote"
        onSelectTask={() => {}}
        onRepoPathChange={() => {}}
        onBranchChange={() => {}}
        onTitleChange={() => {}}
        onDescriptionChange={() => {}}
        onSuccessCriteriaChange={() => {}}
        onRelevantFactsChange={() => {}}
        onRelatedLinksChange={() => {}}
        onExecutionTargetChange={() => {}}
        onDispatch={() => {}}
      />,
    );

    expect(
      screen.getByText("ambiguous task は packet 化できません"),
    ).toBeDefined();
  });
});
