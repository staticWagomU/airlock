import type { SubAgentTask } from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SubAgentPanel } from "../SubAgentPanel.js";

afterEach(cleanup);

function createSubAgent(overrides: Partial<SubAgentTask> = {}): SubAgentTask {
  return {
    id: "sa-1",
    parentTaskId: "task-001",
    prompt: "Fix the linting errors in src/index.ts",
    status: "running",
    startedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("SubAgentPanel", () => {
  it("shows empty message when no sub-agents", () => {
    render(<SubAgentPanel subAgents={[]} />);
    expect(screen.getByText("サブエージェントなし")).toBeDefined();
  });

  it("renders running sub-agent with blue badge", () => {
    const agent = createSubAgent({ status: "running" });
    render(<SubAgentPanel subAgents={[agent]} />);
    expect(screen.getByText("実行中")).toBeDefined();
    expect(screen.getByText("sa-1")).toBeDefined();
  });

  it("renders completed sub-agent with green badge", () => {
    const agent = createSubAgent({
      status: "completed",
      result: "All linting errors fixed",
      completedAt: "2026-01-01T00:01:00.000Z",
    });
    render(<SubAgentPanel subAgents={[agent]} />);
    expect(screen.getByText("完了")).toBeDefined();
  });

  it("renders failed sub-agent with red badge", () => {
    const agent = createSubAgent({
      status: "failed",
      error: "Process exited with code 1",
      completedAt: "2026-01-01T00:00:30.000Z",
    });
    render(<SubAgentPanel subAgents={[agent]} />);
    expect(screen.getByText("失敗")).toBeDefined();
  });

  it("shows duration for completed agents", () => {
    const agent = createSubAgent({
      status: "completed",
      result: "Done",
      startedAt: "2026-01-01T00:00:00.000Z",
      completedAt: "2026-01-01T00:01:30.000Z",
    });
    render(<SubAgentPanel subAgents={[agent]} />);
    expect(screen.getByText("1m 30s")).toBeDefined();
  });

  it("displays parent task ID", () => {
    const agent = createSubAgent({ parentTaskId: "task-xyz" });
    render(<SubAgentPanel subAgents={[agent]} />);
    expect(screen.getByText(/親タスク: task-xyz/)).toBeDefined();
  });

  it("truncates long prompts", () => {
    const longPrompt = "A".repeat(100);
    const agent = createSubAgent({ prompt: longPrompt });
    render(<SubAgentPanel subAgents={[agent]} />);
    // Should be truncated to 80 chars + "..."
    const expected = `${"A".repeat(80)}...`;
    expect(screen.getByText(expected)).toBeDefined();
  });

  it("shows summary counts", () => {
    const agents = [
      createSubAgent({ id: "sa-1", status: "running" }),
      createSubAgent({
        id: "sa-2",
        status: "completed",
        result: "ok",
        completedAt: "2026-01-01T00:01:00.000Z",
      }),
      createSubAgent({
        id: "sa-3",
        status: "failed",
        error: "err",
        completedAt: "2026-01-01T00:01:00.000Z",
      }),
    ];
    render(<SubAgentPanel subAgents={agents} />);
    expect(screen.getByText("3件")).toBeDefined();
    expect(screen.getByText("1 実行中")).toBeDefined();
    expect(screen.getByText("1 完了")).toBeDefined();
    expect(screen.getByText("1 失敗")).toBeDefined();
  });

  it("toggles result detail on click", () => {
    const agent = createSubAgent({
      status: "completed",
      result: "All linting errors fixed",
      completedAt: "2026-01-01T00:01:00.000Z",
    });
    render(<SubAgentPanel subAgents={[agent]} />);

    // Detail button should exist
    const detailBtn = screen.getByText("詳細");
    expect(detailBtn).toBeDefined();

    // Result should not be visible initially
    expect(screen.queryByText("All linting errors fixed")).toBeNull();

    // Click to expand
    fireEvent.click(detailBtn);
    expect(screen.getByText("All linting errors fixed")).toBeDefined();

    // Click to collapse
    fireEvent.click(screen.getByText("閉じる"));
    expect(screen.queryByText("All linting errors fixed")).toBeNull();
  });

  it("toggles error detail on click", () => {
    const agent = createSubAgent({
      status: "failed",
      error: "Process exited with code 1",
      completedAt: "2026-01-01T00:00:30.000Z",
    });
    render(<SubAgentPanel subAgents={[agent]} />);

    fireEvent.click(screen.getByText("詳細"));
    expect(screen.getByText("Process exited with code 1")).toBeDefined();
    expect(screen.getByText("エラー")).toBeDefined();
  });
});
