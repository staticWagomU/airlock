import type { TaskMarkdown } from "@symphony/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskList } from "../TaskList.js";

afterEach(cleanup);

function createTask(overrides: Partial<TaskMarkdown> = {}): TaskMarkdown {
  return {
    id: "task-1",
    source_line: "Fix the bug",
    state: "running",
    mode: "ai",
    repo: "my-repo",
    host: "localhost",
    agent: "claude",
    priority: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    workspace: "/tmp/ws",
    branch: "main",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
    ...overrides,
  };
}

describe("TaskList", () => {
  it("renders task list", () => {
    const tasks = [
      createTask({ id: "t1", source_line: "Task A" }),
      createTask({ id: "t2", source_line: "Task B" }),
    ];
    render(<TaskList tasks={tasks} />);
    expect(screen.getByText("Task A")).toBeDefined();
    expect(screen.getByText("Task B")).toBeDefined();
  });

  it("shows empty message when no tasks", () => {
    render(<TaskList tasks={[]} />);
    expect(screen.getByText("タスクなし")).toBeDefined();
  });

  it("filters tasks by state", () => {
    const tasks = [
      createTask({ id: "t1", source_line: "Running Task", state: "running" }),
      createTask({ id: "t2", source_line: "Done Task", state: "done" }),
    ];
    render(<TaskList tasks={tasks} />);

    // Click done filter button (the button element, not the task badge)
    const doneButtons = screen.getAllByText("完了");
    const filterButton = doneButtons.find(
      (el) => el.tagName.toLowerCase() === "button",
    );
    if (!filterButton) throw new Error("Filter button not found");
    fireEvent.click(filterButton);
    expect(screen.queryByText("Running Task")).toBeNull();
    expect(screen.getByText("Done Task")).toBeDefined();
  });

  it("calls onTaskClick when task is clicked", () => {
    const onTaskClick = vi.fn();
    const task = createTask({ id: "t1", source_line: "Clickable Task" });
    render(<TaskList tasks={[task]} onTaskClick={onTaskClick} />);
    fireEvent.click(screen.getByText("Clickable Task"));
    expect(onTaskClick).toHaveBeenCalledWith(task);
  });
});
