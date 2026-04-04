import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskDetailPanelProps } from "../TaskDetailPanel.js";
import { TaskDetailPanel } from "../TaskDetailPanel.js";

afterEach(cleanup);

type TaskProp = NonNullable<TaskDetailPanelProps["task"]>;

function createTask(overrides: Partial<TaskProp> = {}): TaskProp {
  return {
    id: "task-1",
    boundary: "work",
    original: {
      text: "来週の会議の準備をする",
      title: "会議準備タスク",
    },
    enrichment: {
      summary: "来週の定例会議に向けた準備",
      confidence: 0.9,
    },
    evidence: [
      {
        sourceKind: "email",
        sourceRef: "msg:abc",
        excerpt: "会議アジェンダを共有します",
        rationale: "関連メール",
      },
    ],
    state: { kind: "enriched" },
    ...overrides,
  };
}

describe("TaskDetailPanel", () => {
  it("renders 'タスクを選択してください' when task is null", () => {
    render(<TaskDetailPanel task={null} />);
    expect(screen.getByText("タスクを選択してください")).toBeDefined();
  });

  it("renders task title when task provided", () => {
    render(<TaskDetailPanel task={createTask()} />);
    expect(screen.getByText("会議準備タスク")).toBeDefined();
  });

  it("renders boundary indicator", () => {
    render(<TaskDetailPanel task={createTask({ boundary: "private" })} />);
    expect(screen.getByText("Private")).toBeDefined();
  });

  it("renders original text", () => {
    render(<TaskDetailPanel task={createTask()} />);
    expect(screen.getByText("オリジナル")).toBeDefined();
    expect(screen.getByText("来週の会議の準備をする")).toBeDefined();
  });

  it("contains EnrichmentPanel content", () => {
    render(<TaskDetailPanel task={createTask()} />);
    // Summary from enrichment
    expect(screen.getByText("来週の定例会議に向けた準備")).toBeDefined();
    // Confidence
    expect(screen.getByText("90%")).toBeDefined();
  });

  it("contains EvidenceList content", () => {
    render(<TaskDetailPanel task={createTask()} />);
    expect(screen.getByText("Email")).toBeDefined();
    expect(screen.getByText("会議アジェンダを共有します")).toBeDefined();
  });

  it("close button calls onClose", () => {
    const onClose = vi.fn();
    render(<TaskDetailPanel task={createTask()} onClose={onClose} />);

    // The close button renders ✕ (&#10005;)
    const closeButton = screen.getByText("\u2715");
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
