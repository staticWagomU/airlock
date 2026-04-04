import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AgentLogPanel } from "../AgentLogPanel.js";
import type { AgentLogPanelProps } from "../AgentLogPanel.js";

afterEach(cleanup);

type LogEntry = AgentLogPanelProps["logs"][number];

function createLog(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    taskId: "task-abcdef12-3456-7890",
    sessionId: "session-001",
    message: "Running lint check",
    timestamp: "2026-04-04T09:15:30.000Z",
    ...overrides,
  };
}

describe("AgentLogPanel", () => {
  it("renders 'ログなし' when logs array is empty", () => {
    render(<AgentLogPanel logs={[]} />);
    expect(screen.getByText("ログなし")).toBeDefined();
  });

  it("renders header 'エージェントログ'", () => {
    render(<AgentLogPanel logs={[]} />);
    expect(screen.getByText("エージェントログ")).toBeDefined();
  });

  it("shows grey dot indicator when logs are empty", () => {
    const { container } = render(<AgentLogPanel logs={[]} />);
    const dot = container.querySelector("span.rounded-full");
    expect(dot).not.toBeNull();
    expect(dot?.className).toContain("bg-[#D1D5DB]");
  });

  it("shows green dot indicator when logs exist", () => {
    const { container } = render(<AgentLogPanel logs={[createLog()]} />);
    const dot = container.querySelector("span.rounded-full");
    expect(dot).not.toBeNull();
    expect(dot?.className).toContain("bg-[#059669]");
  });

  it("renders log entry with HH:mm:ss timestamp", () => {
    // Use a UTC timestamp; formatTime uses local time via Date.getHours()
    const ts = "2026-04-04T09:15:30.000Z";
    const d = new Date(ts);
    const expected = [
      String(d.getHours()).padStart(2, "0"),
      String(d.getMinutes()).padStart(2, "0"),
      String(d.getSeconds()).padStart(2, "0"),
    ].join(":");

    render(<AgentLogPanel logs={[createLog({ timestamp: ts })]} />);
    expect(screen.getByText(expected)).toBeDefined();
  });

  it("renders truncated taskId (first 8 chars)", () => {
    render(
      <AgentLogPanel
        logs={[createLog({ taskId: "abcdef12-3456-7890-xxxx" })]}
      />,
    );
    expect(screen.getByText("abcdef12")).toBeDefined();
  });

  it("renders the log message", () => {
    render(
      <AgentLogPanel
        logs={[createLog({ message: "Compiling TypeScript" })]}
      />,
    );
    expect(screen.getByText("Compiling TypeScript")).toBeDefined();
  });

  it("renders newest logs first (reversed order)", () => {
    const logs = [
      createLog({
        message: "First",
        timestamp: "2026-04-04T09:00:00.000Z",
        sessionId: "s1",
      }),
      createLog({
        message: "Second",
        timestamp: "2026-04-04T09:01:00.000Z",
        sessionId: "s2",
      }),
      createLog({
        message: "Third",
        timestamp: "2026-04-04T09:02:00.000Z",
        sessionId: "s3",
      }),
    ];

    const { container } = render(<AgentLogPanel logs={logs} />);
    const entries = container.querySelectorAll(".divide-y > div");
    expect(entries.length).toBe(3);

    // Newest (Third) should come first in the DOM
    expect(entries[0].textContent).toContain("Third");
    expect(entries[1].textContent).toContain("Second");
    expect(entries[2].textContent).toContain("First");
  });

  it("respects maxDisplay prop and caps visible entries", () => {
    const logs = Array.from({ length: 5 }, (_, i) =>
      createLog({
        message: `Log ${i}`,
        sessionId: `s-${i}`,
        timestamp: `2026-04-04T09:0${i}:00.000Z`,
      }),
    );

    const { container } = render(
      <AgentLogPanel logs={logs} maxDisplay={3} />,
    );
    const entries = container.querySelectorAll(".divide-y > div");
    // maxDisplay=3 means only the last 3 logs are shown
    expect(entries.length).toBe(3);

    // The last 3 logs are indices 2,3,4; reversed → Log 4, Log 3, Log 2
    expect(entries[0].textContent).toContain("Log 4");
    expect(entries[1].textContent).toContain("Log 3");
    expect(entries[2].textContent).toContain("Log 2");
  });

  it("shows log count badge when logs exist", () => {
    const logs = [createLog(), createLog({ sessionId: "s2" })];
    render(<AgentLogPanel logs={logs} />);
    expect(screen.getByText("2件")).toBeDefined();
  });

  it("does not show log count badge when logs are empty", () => {
    render(<AgentLogPanel logs={[]} />);
    expect(screen.queryByText("0件")).toBeNull();
  });
});
