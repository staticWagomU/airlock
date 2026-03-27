import type { TriageResult } from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TriageView } from "../TriageView.js";

afterEach(cleanup);

function createTriageResult(
  overrides: Partial<TriageResult> = {},
): TriageResult {
  return {
    entry: {
      description: "Deploy staging",
      raw: "Deploy staging @ai",
      repo: "my-repo",
    },
    suggestion: "ai",
    confidence: "high",
    reason: "Simple deployment task",
    ...overrides,
  };
}

describe("TriageView", () => {
  it("shows empty message when queue is empty", () => {
    render(
      <TriageView
        queue={[]}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onHold={vi.fn()}
      />,
    );
    expect(screen.getByText("全て対応済み")).toBeDefined();
  });

  it("renders triage items", () => {
    const item = createTriageResult();
    render(
      <TriageView
        queue={[item]}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onHold={vi.fn()}
      />,
    );
    expect(screen.getByText("Deploy staging")).toBeDefined();
    expect(screen.getByText(/トリアージキュー/)).toBeDefined();
  });

  it("calls onApprove when AI実行 is clicked", () => {
    const onApprove = vi.fn();
    const item = createTriageResult();
    render(
      <TriageView
        queue={[item]}
        onApprove={onApprove}
        onReject={vi.fn()}
        onHold={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("AI実行"));
    expect(onApprove).toHaveBeenCalledWith("Deploy staging");
  });

  it("calls onReject when 自分でやる is clicked", () => {
    const onReject = vi.fn();
    const item = createTriageResult();
    render(
      <TriageView
        queue={[item]}
        onApprove={vi.fn()}
        onReject={onReject}
        onHold={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("自分でやる"));
    expect(onReject).toHaveBeenCalledWith("Deploy staging");
  });
});
