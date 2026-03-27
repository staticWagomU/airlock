import type {
  RuntimeSnapshot,
  TaskMarkdown,
  TriageResult,
} from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { useSymphonyStore } from "../store.js";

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
    ...overrides,
  };
}

function createTriageResult(
  overrides: Partial<TriageResult> = {},
): TriageResult {
  return {
    entry: {
      description: "Deploy staging",
      raw: "Deploy staging @ai",
    },
    suggestion: "ai",
    confidence: "high",
    reason: "Simple task",
    ...overrides,
  };
}

describe("SymphonyStore", () => {
  it("has correct initial state", () => {
    const state = useSymphonyStore.getState();
    expect(state.tasks).toEqual([]);
    expect(state.snapshot).toBeNull();
    expect(state.triageQueue).toEqual([]);
    expect(state.wsConnected).toBe(false);
    expect(state.currentView).toBe("dashboard");
  });

  it("setTasks updates tasks", () => {
    const tasks = [createTask({ id: "t1" }), createTask({ id: "t2" })];
    useSymphonyStore.getState().setTasks(tasks);
    expect(useSymphonyStore.getState().tasks).toEqual(tasks);
  });

  it("setSnapshot updates snapshot", () => {
    const snapshot = createSnapshot();
    useSymphonyStore.getState().setSnapshot(snapshot);
    expect(useSymphonyStore.getState().snapshot).toEqual(snapshot);
  });

  it("addTriageItem adds to queue", () => {
    // Reset queue
    useSymphonyStore.setState({ triageQueue: [] });
    const item = createTriageResult();
    useSymphonyStore.getState().addTriageItem(item);
    expect(useSymphonyStore.getState().triageQueue).toHaveLength(1);
    expect(useSymphonyStore.getState().triageQueue[0]).toEqual(item);
  });

  it("removeTriageItem removes from queue by description", () => {
    const item1 = createTriageResult({
      entry: { description: "Task A", raw: "Task A" },
    });
    const item2 = createTriageResult({
      entry: { description: "Task B", raw: "Task B" },
    });
    useSymphonyStore.setState({ triageQueue: [item1, item2] });
    useSymphonyStore.getState().removeTriageItem("Task A");
    expect(useSymphonyStore.getState().triageQueue).toHaveLength(1);
    expect(useSymphonyStore.getState().triageQueue[0].entry.description).toBe(
      "Task B",
    );
  });

  it("setView updates current view", () => {
    useSymphonyStore.getState().setView("triage");
    expect(useSymphonyStore.getState().currentView).toBe("triage");
  });

  it("setWsConnected updates connection status", () => {
    useSymphonyStore.getState().setWsConnected(true);
    expect(useSymphonyStore.getState().wsConnected).toBe(true);
    useSymphonyStore.getState().setWsConnected(false);
    expect(useSymphonyStore.getState().wsConnected).toBe(false);
  });
});
