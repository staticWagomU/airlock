import type {
  AgentRunner,
  AgentStatus,
  InboxEntry,
  TaskLock,
  TaskMarkdown,
  TokenUsage,
  WorkflowConfig,
} from "@symphony/shared";
import { vi } from "vitest";
import type { AmbientMonitor } from "../ambient-monitor.js";
import type { TaskMarkdownManager } from "../task-markdown-manager.js";
import type { TriageEngine } from "../triage-engine.js";
import type { WorkspaceManager } from "../workspace-manager.js";

// --- Mock factory functions ---

export function createMockMonitor(): AmbientMonitor {
  const callbacks: ((entries: InboxEntry[]) => void)[] = [];
  return {
    start: vi.fn(),
    stop: vi.fn().mockResolvedValue(undefined),
    onNewEntries: vi.fn((cb: (entries: InboxEntry[]) => void) => {
      callbacks.push(cb);
    }),
    _triggerEntries(entries: InboxEntry[]) {
      for (const cb of callbacks) cb(entries);
    },
  } as unknown as AmbientMonitor & {
    _triggerEntries: (entries: InboxEntry[]) => void;
  };
}

export function createMockTriage(): TriageEngine {
  return {
    analyze: vi.fn().mockImplementation(async (entry: InboxEntry) => ({
      entry,
      suggestion: entry.mode === "ai" ? "ai" : "human",
      confidence: "high" as const,
      reason: "Mock triage",
    })),
  } as unknown as TriageEngine;
}

export function createMockTaskManager(): TaskMarkdownManager {
  return {
    listTasks: vi.fn().mockResolvedValue([]),
    readTask: vi.fn(),
    writeTask: vi.fn(),
    updateTaskState: vi.fn(),
    createTaskFromInboxEntry: vi
      .fn()
      .mockImplementation(async (entry: InboxEntry) => ({
        id: "new-task",
        source_line: entry.raw,
        state: "unclaimed",
        mode: entry.mode ?? "human",
        repo: entry.repo ?? "",
        host: "",
        agent: "",
        priority: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        workspace: "",
        branch: "",
        blocked_by: [],
        retry_count: 0,
        lease_token: null,
      })),
  } as unknown as TaskMarkdownManager;
}

export function createMockWorkspaceManager(): WorkspaceManager {
  return {
    createWorkspace: vi.fn().mockResolvedValue({
      path: "/tmp/workspace/task-001",
      created: true,
    }),
    removeWorkspace: vi.fn().mockResolvedValue(undefined),
    runHook: vi.fn().mockResolvedValue({ stdout: "", stderr: "" }),
  } as unknown as WorkspaceManager;
}

export function createMockAgentRunner(): AgentRunner {
  return {
    initialize: vi
      .fn()
      .mockImplementation(async (_ws: string, task: TaskMarkdown) => ({
        sessionId: "sess-001",
        threadId: "thread-001",
        turnId: "turn-001",
        workspacePath: "/tmp/workspace",
        taskId: task.id,
      })),
    run: vi.fn().mockImplementation(async function* () {
      yield {
        type: "log" as const,
        timestamp: new Date().toISOString(),
        payload: { message: "Mock log" },
      };
      yield {
        type: "status-change" as const,
        timestamp: new Date().toISOString(),
        payload: { status: "completed" },
      };
    }),
    cancel: vi.fn().mockResolvedValue(undefined),
    getStatus: vi.fn().mockResolvedValue("running" as AgentStatus),
    getTokenUsage: vi
      .fn()
      .mockResolvedValue({ input: 10, output: 5, total: 15 } as TokenUsage),
    cleanup: vi.fn(),
  };
}

// --- Default config ---

export const defaultConfig: WorkflowConfig = {
  tracker: {
    kind: "inbox",
    active_states: ["unclaimed", "claimed", "running", "review"],
    terminal_states: ["done", "cancelled"],
  },
  polling: { interval_ms: 100 },
  workspace: { root: "/tmp/symphonytest" },
  hooks: { timeout_ms: 5000 },
  agent: {
    max_concurrent_agents: 2,
    max_retry_backoff_ms: 60000,
    max_concurrent_agents_by_state: {},
    max_turns: 20,
  },
  codex: {
    command: "codex app-server",
    approval_policy: "never",
    thread_sandbox: "workspace-write",
    turn_sandbox_policy: "workspace-write",
    turn_timeout_ms: 3600000,
    read_timeout_ms: 5000,
    stall_timeout_ms: 300000,
  },
};

// --- Test data factory functions ---

export function makeTask(
  overrides: Partial<TaskMarkdown> & { id: string },
): TaskMarkdown {
  return {
    source_line: "Test",
    state: "unclaimed",
    mode: "ai",
    repo: "test",
    host: "",
    agent: "",
    priority: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    workspace: "",
    branch: "",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
    ...overrides,
  };
}

export function makeInboxEntry(overrides?: Partial<InboxEntry>): InboxEntry {
  return {
    description: "Test task",
    mode: "ai",
    raw: "Test task @ai",
    ...overrides,
  };
}

export function createMockTaskLock(): TaskLock {
  return {
    acquire: vi.fn().mockReturnValue(true),
    release: vi.fn().mockReturnValue(true),
    isHeld: vi.fn().mockReturnValue(false),
    holder: vi.fn().mockReturnValue(null),
    refresh: vi.fn().mockReturnValue(true),
  };
}
