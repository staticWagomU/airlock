import type { RuntimeSnapshot, TaskMarkdown } from "@symphony/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Dashboard } from "../Dashboard.js";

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

function createSnapshot(
  overrides: Partial<RuntimeSnapshot> = {},
): RuntimeSnapshot {
  return {
    pollIntervalMs: 5000,
    maxConcurrentAgents: 3,
    running: {},
    claimed: [],
    retryAttempts: {},
    pendingTriage: [],
    awaitingDecision: [],
    tokenTotals: { input: 0, output: 0, total: 0 },
    timestamp: "2026-01-01T00:00:00Z",
    completed: [],
    codexTotals: {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      secondsRunning: 0,
    },
    codexRateLimits: null,
    ...overrides,
  };
}

describe("Dashboard", () => {
  it("shows loading state when snapshot is null", () => {
    render(<Dashboard snapshot={null} tasks={[]} />);
    expect(screen.getByText("接続中...")).toBeDefined();
  });

  it("shows 問題なし when no items awaiting decision", () => {
    const snapshot = createSnapshot();
    render(<Dashboard snapshot={snapshot} tasks={[]} />);
    expect(screen.getByText("問題なし")).toBeDefined();
  });

  it("shows 要対応 count when items need attention", () => {
    const snapshot = createSnapshot({
      awaitingDecision: [
        {
          entry: { description: "test", raw: "test" },
          suggestion: "ai",
          confidence: "high",
          reason: "test reason",
        },
      ],
    });
    render(<Dashboard snapshot={snapshot} tasks={[]} />);
    expect(screen.getByText("要対応 1件")).toBeDefined();
  });

  it("shows running and done counts", () => {
    const task1 = createTask({ id: "t1", state: "running" });
    const task2 = createTask({ id: "t2", state: "done" });
    const snapshot = createSnapshot({
      running: {
        t1: {
          task: task1,
          session: {
            sessionId: "s1",
            threadId: "th1",
            turnId: "tu1",
            workspacePath: "/tmp",
            taskId: "t1",
          },
          liveSession: {
            sessionId: "s1",
            threadId: "th1",
            turnId: "tu1",
            agentPid: null,
            lastAgentEvent: null,
            lastAgentTimestamp: null,
            lastAgentMessage: null,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            lastReportedInputTokens: 0,
            lastReportedOutputTokens: 0,
            lastReportedTotalTokens: 0,
            turnCount: 0,
          },
          runAttempt: {
            taskId: "t1",
            taskIdentifier: "t1",
            attempt: 1,
            workspacePath: "/tmp",
            startedAt: "2026-01-01T00:00:00Z",
            phase: "streaming_turn",
          },
          startedAt: "2026-01-01T00:00:00Z",
        },
      },
    });
    render(<Dashboard snapshot={snapshot} tasks={[task1, task2]} />);
    const counts = screen.getAllByText("1");
    expect(counts.length).toBeGreaterThanOrEqual(2);
  });
});
