import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AgentRunner,
  AgentStatus,
  InboxEntry,
  TaskMarkdown,
  TokenUsage,
  WorkflowConfig,
  WorkflowDefinition,
} from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AmbientMonitor } from "../ambient-monitor.js";
import { Orchestrator, type OrchestratorDeps } from "../orchestrator.js";
import type { TaskMarkdownManager } from "../task-markdown-manager.js";
import type { TriageEngine } from "../triage-engine.js";
import { WorkflowWatcher } from "../workflow-watcher.js";
import type { WorkspaceManager } from "../workspace-manager.js";

// --- Valid WORKFLOW.md content for testing ---
const VALID_WORKFLOW_CONTENT = [
  "---",
  "tracker:",
  "  kind: inbox",
  "  active_states: [unclaimed, running]",
  "  terminal_states: [done, cancelled]",
  "polling:",
  "  interval_ms: 3000",
  "workspace:",
  "  root: /tmp/workspaces",
  "hooks:",
  "  timeout_ms: 30000",
  "agent:",
  "  max_concurrent_agents: 5",
  "  max_retry_backoff_ms: 60000",
  "---",
  "You are a helpful coding assistant.",
  "Task: {{ task.description }}",
].join("\n");

const VALID_WORKFLOW_CONTENT_V2 = [
  "---",
  "tracker:",
  "  kind: inbox",
  "  active_states: [unclaimed, running]",
  "  terminal_states: [done, cancelled]",
  "polling:",
  "  interval_ms: 7000",
  "workspace:",
  "  root: /tmp/workspaces-v2",
  "hooks:",
  "  timeout_ms: 45000",
  "agent:",
  "  max_concurrent_agents: 8",
  "  max_retry_backoff_ms: 90000",
  "---",
  "Updated prompt template v2.",
].join("\n");

const INVALID_YAML_CONTENT = [
  "---",
  "tracker:",
  "  kind: [invalid: yaml: broken",
  "---",
  "Body",
].join("\n");

const INVALID_SCHEMA_CONTENT = [
  "---",
  "tracker:",
  "  kind: inbox",
  "polling:",
  "  interval_ms: -1",
  "---",
  "Prompt",
].join("\n");

describe("WorkflowWatcher", () => {
  let tempDir: string;
  let workflowPath: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-ww-test-"));
    workflowPath = join(tempDir, "WORKFLOW.md");
    await writeFile(workflowPath, VALID_WORKFLOW_CONTENT);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("calls onReload callback when WORKFLOW.md changes with valid content", async () => {
    const watcher = new WorkflowWatcher(workflowPath, { debounceMs: 50 });

    let reloadedWorkflow: WorkflowDefinition | null = null;
    watcher.onReload((workflow) => {
      reloadedWorkflow = workflow;
    });

    watcher.start();

    // Modify the file with valid content
    await writeFile(workflowPath, VALID_WORKFLOW_CONTENT_V2);

    // Wait for debounce + file processing
    await new Promise((r) => setTimeout(r, 500));

    await watcher.stop();

    expect(reloadedWorkflow).not.toBeNull();
    const workflow = reloadedWorkflow as unknown as WorkflowDefinition;
    expect(workflow.config.polling.interval_ms).toBe(7000);
    expect(workflow.config.agent.max_concurrent_agents).toBe(8);
    expect(workflow.promptTemplate).toContain("Updated prompt template v2");
  });

  it("calls onError callback when WORKFLOW.md has invalid YAML", async () => {
    const watcher = new WorkflowWatcher(workflowPath, { debounceMs: 50 });

    let errorReceived: Error | null = null;
    let reloadCalled = false;

    watcher.onError((error) => {
      errorReceived = error;
    });
    watcher.onReload(() => {
      reloadCalled = true;
    });

    watcher.start();

    // Overwrite with invalid YAML
    await writeFile(workflowPath, INVALID_YAML_CONTENT);

    // Wait for debounce + file processing
    await new Promise((r) => setTimeout(r, 500));

    await watcher.stop();

    expect(errorReceived).toBeInstanceOf(Error);
    expect(reloadCalled).toBe(false);
  });

  it("preserves last valid config after reload error", async () => {
    const watcher = new WorkflowWatcher(workflowPath, { debounceMs: 50 });

    let _reloadCount = 0;
    watcher.onReload(() => {
      _reloadCount++;
    });
    watcher.onError(() => {
      // expected error, do nothing
    });

    watcher.start();

    // Step 1: Trigger successful reload with valid content
    await writeFile(workflowPath, VALID_WORKFLOW_CONTENT_V2);
    await new Promise((r) => setTimeout(r, 500));

    // Save the current workflow after successful reload
    const validWorkflow = watcher.getCurrentWorkflow();
    expect(validWorkflow).not.toBeNull();
    expect(validWorkflow?.config.polling.interval_ms).toBe(7000);

    // Step 2: Trigger error reload with invalid schema
    await writeFile(workflowPath, INVALID_SCHEMA_CONTENT);
    await new Promise((r) => setTimeout(r, 500));

    // getCurrentWorkflow should still return the previous valid config
    const afterError = watcher.getCurrentWorkflow();
    expect(afterError).not.toBeNull();
    expect(afterError?.config.polling.interval_ms).toBe(7000);
    expect(afterError).toEqual(validWorkflow);

    await watcher.stop();
  });

  it("does not trigger callbacks after stop()", async () => {
    const watcher = new WorkflowWatcher(workflowPath, { debounceMs: 50 });

    let reloadCalled = false;
    let errorCalled = false;

    watcher.onReload(() => {
      reloadCalled = true;
    });
    watcher.onError(() => {
      errorCalled = true;
    });

    watcher.start();

    // Stop the watcher before modifying the file
    await watcher.stop();

    // Modify the file after stop
    await writeFile(workflowPath, VALID_WORKFLOW_CONTENT_V2);

    // Wait to ensure no callbacks fire
    await new Promise((r) => setTimeout(r, 500));

    expect(reloadCalled).toBe(false);
    expect(errorCalled).toBe(false);
  });
});

// --- Orchestrator.updateConfig test ---
// Re-use mock helpers from orchestrator.test.ts patterns

function createMockMonitor(): AmbientMonitor {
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

function createMockTriage(): TriageEngine {
  return {
    analyze: vi.fn().mockImplementation(async (entry: InboxEntry) => ({
      entry,
      suggestion: entry.mode === "ai" ? "ai" : "human",
      confidence: "high" as const,
      reason: "Mock triage",
    })),
  } as unknown as TriageEngine;
}

function createMockTaskManager(): TaskMarkdownManager {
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

function createMockWorkspaceManager(): WorkspaceManager {
  return {
    createWorkspace: vi.fn().mockResolvedValue({
      path: "/tmp/workspace/task-001",
      created: true,
    }),
    removeWorkspace: vi.fn().mockResolvedValue(undefined),
    runHook: vi.fn().mockResolvedValue({ stdout: "", stderr: "" }),
  } as unknown as WorkspaceManager;
}

function createMockAgentRunner(): AgentRunner {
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

describe("Orchestrator.updateConfig", () => {
  const defaultConfig: WorkflowConfig = {
    tracker: {
      kind: "inbox",
      active_states: ["unclaimed", "claimed", "running", "review"],
      terminal_states: ["done", "cancelled"],
    },
    polling: { interval_ms: 5000 },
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

  let deps: OrchestratorDeps;

  beforeEach(() => {
    const monitor = createMockMonitor();
    deps = {
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager: createMockTaskManager(),
      workspaceManager: createMockWorkspaceManager(),
      agentRunner: createMockAgentRunner(),
      config: { ...defaultConfig },
      tasksDir: "/tmp/tasks",
    };
  });

  it("updates polling interval and restarts timer", () => {
    const orchestrator = new Orchestrator(deps);
    orchestrator.start();

    // Verify initial config
    let snapshot = orchestrator.getSnapshot();
    expect(snapshot.pollIntervalMs).toBe(5000);

    // Update config with new polling interval
    const newConfig: WorkflowConfig = {
      ...defaultConfig,
      polling: { interval_ms: 10000 },
      agent: {
        max_concurrent_agents: 4,
        max_retry_backoff_ms: 120000,
        max_concurrent_agents_by_state: {},
        max_turns: 20,
      },
    };

    orchestrator.updateConfig(newConfig);

    // Verify the config is updated
    snapshot = orchestrator.getSnapshot();
    expect(snapshot.pollIntervalMs).toBe(10000);
    expect(snapshot.maxConcurrentAgents).toBe(4);

    orchestrator.stop();
  });
});
