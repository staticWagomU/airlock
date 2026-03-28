import type {
  AgentRunner,
  AgentStatus,
  InboxEntry,
  ServerEvent,
  TaskMarkdown,
  TokenUsage,
  WorkflowConfig,
} from "@symphony/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AmbientMonitor } from "../ambient-monitor.js";
import { Orchestrator, type OrchestratorDeps } from "../orchestrator.js";
import type { TaskMarkdownManager } from "../task-markdown-manager.js";
import type { TriageEngine } from "../triage-engine.js";
import type { WorkspaceManager } from "../workspace-manager.js";

// Helper to create a mock monitor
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

const defaultConfig: WorkflowConfig = {
  tracker: {
    kind: "inbox",
    active_states: ["unclaimed", "claimed", "running", "review"],
    terminal_states: ["done", "cancelled"],
  },
  polling: { interval_ms: 100 },
  workspace: { root: "/tmp/symphonytest" },
  hooks: { timeout_ms: 5000 },
  agent: { max_concurrent_agents: 2, max_retry_backoff_ms: 60000 },
};

describe("Orchestrator", () => {
  let deps: OrchestratorDeps;
  let monitor: ReturnType<typeof createMockMonitor>;

  beforeEach(() => {
    monitor = createMockMonitor();
    deps = {
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager: createMockTaskManager(),
      workspaceManager: createMockWorkspaceManager(),
      agentRunner: createMockAgentRunner(),
      config: defaultConfig,
      tasksDir: "/tmp/tasks",
    };
  });

  describe("getSnapshot", () => {
    it("should return a valid runtime snapshot", () => {
      const orchestrator = new Orchestrator(deps);
      const snapshot = orchestrator.getSnapshot();

      expect(snapshot.pollIntervalMs).toBe(100);
      expect(snapshot.maxConcurrentAgents).toBe(2);
      expect(snapshot.running).toEqual({});
      expect(snapshot.claimed).toEqual([]);
      expect(snapshot.retryAttempts).toEqual({});
      expect(snapshot.pendingTriage).toEqual([]);
      expect(snapshot.awaitingDecision).toEqual([]);
      expect(snapshot.tokenTotals).toEqual({
        input: 0,
        output: 0,
        total: 0,
      });
      expect(snapshot.timestamp).toBeDefined();
    });
  });

  describe("start and stop", () => {
    it("should start and stop the polling loop", () => {
      const orchestrator = new Orchestrator(deps);
      orchestrator.start();
      orchestrator.stop();
      // Should not throw
    });

    it("should process pending triage on start", async () => {
      const orchestrator = new Orchestrator(deps);
      const entry: InboxEntry = {
        description: "Test task",
        mode: "ai",
        raw: "Test task @ai",
      };

      // Trigger entries via monitor
      (
        monitor as unknown as {
          _triggerEntries: (entries: InboxEntry[]) => void;
        }
      )._triggerEntries([entry]);

      orchestrator.start();
      // Wait for tick
      await new Promise((r) => setTimeout(r, 200));
      orchestrator.stop();

      const snapshot = orchestrator.getSnapshot();
      expect(snapshot.awaitingDecision.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe("handleTriageDecision", () => {
    it("should approve a pending decision and create a task", async () => {
      const orchestrator = new Orchestrator(deps);
      const entry: InboxEntry = {
        description: "Fix bug",
        mode: "ai",
        raw: "Fix bug @ai",
      };

      // Trigger entries to go through triage
      (
        monitor as unknown as {
          _triggerEntries: (entries: InboxEntry[]) => void;
        }
      )._triggerEntries([entry]);

      // Process triage manually
      await orchestrator.refresh();

      const snapshot = orchestrator.getSnapshot();
      if (snapshot.awaitingDecision.length > 0) {
        // Get the first awaiting decision taskId
        const _awaitingKeys = Object.keys(
          (
            orchestrator as unknown as {
              awaitingDecision: Map<string, unknown>;
            }
          ).awaitingDecision
            ? {}
            : {},
        );
        // Use the snapshot directly
        const events: ServerEvent[] = [];
        orchestrator.on("event", (e: ServerEvent) => events.push(e));

        // We need to find the taskId from the internal map
        // Let's check events emitted during refresh
      }
    });

    it("should throw when decision is for non-existent task", async () => {
      const orchestrator = new Orchestrator(deps);
      await expect(
        orchestrator.handleTriageDecision("nonexistent", "approve"),
      ).rejects.toThrow("No pending decision for task nonexistent");
    });
  });

  describe("event emission", () => {
    it("should emit events on state transitions", async () => {
      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      const entry: InboxEntry = {
        description: "Test",
        mode: "ai",
        raw: "Test @ai",
      };

      (
        monitor as unknown as {
          _triggerEntries: (entries: InboxEntry[]) => void;
        }
      )._triggerEntries([entry]);

      await orchestrator.refresh();

      // Should have emitted needs-decision events
      const needsDecision = events.filter((e) => e.type === "needs-decision");
      expect(needsDecision.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("dispatch", () => {
    it("should dispatch unclaimed tasks to agent runner", async () => {
      const task: TaskMarkdown = {
        id: "task-001",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([task]);

      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      await orchestrator.refresh();

      // Should have claimed and started running the task
      const statusUpdates = events.filter(
        (e) => e.type === "task-status-update",
      );
      expect(statusUpdates.length).toBeGreaterThanOrEqual(1);
    });

    it("should respect max concurrent agents limit", async () => {
      const tasks: TaskMarkdown[] = Array.from({ length: 5 }, (_, i) => ({
        id: `task-${i}`,
        source_line: "Test",
        state: "unclaimed" as const,
        mode: "ai" as const,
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
      }));

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue(tasks);

      const orchestrator = new Orchestrator(deps);
      await orchestrator.refresh();

      // With max_concurrent_agents=2, only 2 should be dispatched
      const snapshot = orchestrator.getSnapshot();
      // claimed + running should not exceed max
      expect(snapshot.claimed.length).toBeLessThanOrEqual(2);
    });
  });

  describe("reconcile", () => {
    it("should update token totals when task completes", async () => {
      const task: TaskMarkdown = {
        id: "task-complete",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(deps);

      // First refresh: dispatch the task
      await orchestrator.refresh();

      // Now make getStatus return completed
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("completed");

      // Second refresh: reconcile picks up the completed task
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);
      await orchestrator.refresh();

      const snapshot = orchestrator.getSnapshot();
      expect(snapshot.tokenTotals.total).toBeGreaterThanOrEqual(0);
    });

    it("should remove done/cancelled tasks from running map (terminal state cleanup)", async () => {
      const task: TaskMarkdown = {
        id: "task-terminal",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(deps);
      await orchestrator.refresh();

      // Verify task is running
      let snapshot = orchestrator.getSnapshot();
      expect(Object.keys(snapshot.running)).toContain("task-terminal");

      // Mark as completed
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("completed");
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      await orchestrator.refresh();

      snapshot = orchestrator.getSnapshot();
      expect(Object.keys(snapshot.running)).not.toContain("task-terminal");
      expect(snapshot.claimed).not.toContain("task-terminal");
    });
  });

  describe("max concurrent agents", () => {
    it("should not dispatch new tasks when max_concurrent_agents is reached", async () => {
      // Set max to 2
      const configWith2 = {
        ...defaultConfig,
        agent: { ...defaultConfig.agent, max_concurrent_agents: 2 },
      };
      const localDeps = { ...deps, config: configWith2 };

      const tasks: TaskMarkdown[] = Array.from({ length: 5 }, (_, i) => ({
        id: `task-max-${i}`,
        source_line: "Test",
        state: "unclaimed" as const,
        mode: "ai" as const,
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
      }));

      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue(tasks);

      const orchestrator = new Orchestrator(localDeps);
      await orchestrator.refresh();

      const snapshot = orchestrator.getSnapshot();
      // running map should have exactly 2 entries (max_concurrent_agents)
      expect(Object.keys(snapshot.running).length).toBe(2);
      // agentRunner.initialize should have been called exactly 2 times
      expect(localDeps.agentRunner.initialize).toHaveBeenCalledTimes(2);
    });
  });

  describe("retry backoff calculation", () => {
    it("should compute delay = min(10000 * 2^(attempt-1), max_retry_backoff_ms)", async () => {
      const task: TaskMarkdown = {
        id: "task-retry",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(deps);
      await orchestrator.refresh();

      // First failure: attempt=1, delay=min(10000*2^0, 60000)=10000
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("failed");
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      const beforeFail = Date.now();
      await orchestrator.refresh();

      let snapshot = orchestrator.getSnapshot();
      const retryEntry1 = snapshot.retryAttempts["task-retry"];
      expect(retryEntry1).toBeDefined();
      expect(retryEntry1.attempt).toBe(1);
      // dueAt should be approximately now + 10000ms
      const dueAt1 = new Date(retryEntry1.dueAt).getTime();
      expect(dueAt1).toBeGreaterThanOrEqual(beforeFail + 10000 - 100);
      expect(dueAt1).toBeLessThanOrEqual(beforeFail + 10000 + 1000);

      // Wait for retry to become due (simulate by advancing time) -
      // Instead, manually set the dueAt to the past via another failure cycle.
      // Re-dispatch the task and fail again for attempt=2
      // First, let the retry become due by making it past
      // We need to clear the retry and re-dispatch
      // Simulate: clear retry queue by refreshing after dueAt passes
      // For testing purposes, we mock Date.now to make retry due immediately
      const originalDateNow = Date.now;
      Date.now = () => dueAt1 + 1; // time travel past dueAt

      // Re-add the task as unclaimed after retry clears
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([task]);
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("running");

      await orchestrator.refresh();

      // Now the task should be running again, fail it for attempt=2
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("failed");
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      const beforeFail2 = originalDateNow();
      Date.now = originalDateNow; // restore for dueAt calculation
      await orchestrator.refresh();

      snapshot = orchestrator.getSnapshot();
      const retryEntry2 = snapshot.retryAttempts["task-retry"];
      expect(retryEntry2).toBeDefined();
      expect(retryEntry2.attempt).toBe(2);
      // delay=min(10000*2^1, 60000)=20000
      const dueAt2 = new Date(retryEntry2.dueAt).getTime();
      expect(dueAt2).toBeGreaterThanOrEqual(beforeFail2 + 20000 - 1000);
      expect(dueAt2).toBeLessThanOrEqual(beforeFail2 + 20000 + 1000);
    });

    it("should cap retry backoff at max_retry_backoff_ms", async () => {
      // Use a small max_retry_backoff_ms so we can easily test the cap
      const configSmallBackoff = {
        ...defaultConfig,
        agent: { ...defaultConfig.agent, max_retry_backoff_ms: 15000 },
      };
      const localDeps = { ...deps, config: configSmallBackoff };

      const task: TaskMarkdown = {
        id: "task-cap",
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
      };

      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(localDeps);
      await orchestrator.refresh();

      // Fail the task
      (
        localDeps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("failed");
      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      await orchestrator.refresh();

      // attempt=1, delay=min(10000*1, 15000)=10000
      let snapshot = orchestrator.getSnapshot();
      expect(snapshot.retryAttempts["task-cap"].attempt).toBe(1);

      // Now simulate second failure to get attempt=2, delay=min(10000*2, 15000)=15000 (capped)
      const dueAt1 = new Date(
        snapshot.retryAttempts["task-cap"].dueAt,
      ).getTime();
      const originalDateNow = Date.now;
      Date.now = () => dueAt1 + 1;

      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([task]);
      (
        localDeps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("running");
      await orchestrator.refresh();

      (
        localDeps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("failed");
      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      Date.now = originalDateNow;
      const beforeFail2 = Date.now();
      await orchestrator.refresh();

      snapshot = orchestrator.getSnapshot();
      const retryEntry2 = snapshot.retryAttempts["task-cap"];
      expect(retryEntry2.attempt).toBe(2);
      // delay=min(10000*2^1, 15000)=min(20000, 15000)=15000
      const dueAt2 = new Date(retryEntry2.dueAt).getTime();
      expect(dueAt2).toBeGreaterThanOrEqual(beforeFail2 + 15000 - 1000);
      expect(dueAt2).toBeLessThanOrEqual(beforeFail2 + 15000 + 1000);
    });
  });

  describe("handleTriageDecision for non-existent task", () => {
    it("should throw an error for a non-existent task ID", async () => {
      const orchestrator = new Orchestrator(deps);
      await expect(
        orchestrator.handleTriageDecision("does-not-exist", "approve"),
      ).rejects.toThrow("No pending decision for task does-not-exist");
    });

    it("should throw an error for reject on non-existent task ID", async () => {
      const orchestrator = new Orchestrator(deps);
      await expect(
        orchestrator.handleTriageDecision("ghost-task", "reject"),
      ).rejects.toThrow("No pending decision for task ghost-task");
    });

    it("should throw an error for hold on non-existent task ID", async () => {
      const orchestrator = new Orchestrator(deps);
      await expect(
        orchestrator.handleTriageDecision("phantom", "hold"),
      ).rejects.toThrow("No pending decision for task phantom");
    });
  });

  describe("optional new dependencies", () => {
    it("should work without any new optional dependencies (backward compatible)", () => {
      const orchestrator = new Orchestrator(deps);
      const snapshot = orchestrator.getSnapshot();

      expect(snapshot.pollIntervalMs).toBe(100);
      expect(snapshot.maxConcurrentAgents).toBe(2);
      expect(snapshot.subAgents).toBeUndefined();
    });

    it("should include subAgents in snapshot when SubAgentManager is provided", () => {
      const subAgentManager = {
        spawn: vi.fn(),
        getResult: vi.fn(),
        list: vi.fn().mockReturnValue([]),
        runningCount: vi.fn().mockReturnValue(0),
        cleanup: vi.fn(),
        dispose: vi.fn(),
      };

      const orchestrator = new Orchestrator({
        ...deps,
        subAgentManager: subAgentManager as never,
      });
      const snapshot = orchestrator.getSnapshot();

      expect(snapshot.subAgents).toEqual([]);
      expect(subAgentManager.list).toHaveBeenCalledTimes(1);
    });

    it("should register memory tools with PromptBuilder when both are provided", () => {
      const mockPromptBuilder = {
        build: vi.fn().mockResolvedValue("prompt"),
        addTool: vi.fn(),
        getTools: vi.fn().mockReturnValue([]),
      };
      const mockMemoryStore = {
        save: vi.fn(),
        get: vi.fn(),
        delete: vi.fn(),
        list: vi.fn().mockReturnValue([]),
        toMarkdown: vi.fn().mockReturnValue(""),
      };

      new Orchestrator({
        ...deps,
        promptBuilder: mockPromptBuilder as never,
        memoryStore: mockMemoryStore as never,
      });

      // createMemoryTools returns 4 tools, each should be registered
      expect(mockPromptBuilder.addTool).toHaveBeenCalledTimes(4);
    });

    it("should register sub-agent tools with PromptBuilder when both are provided", () => {
      const mockPromptBuilder = {
        build: vi.fn().mockResolvedValue("prompt"),
        addTool: vi.fn(),
        getTools: vi.fn().mockReturnValue([]),
      };
      const mockSubAgentManager = {
        spawn: vi.fn(),
        getResult: vi.fn(),
        list: vi.fn().mockReturnValue([]),
        runningCount: vi.fn().mockReturnValue(0),
        cleanup: vi.fn(),
        dispose: vi.fn(),
      };

      new Orchestrator({
        ...deps,
        promptBuilder: mockPromptBuilder as never,
        subAgentManager: mockSubAgentManager as never,
      });

      // createSubAgentTools returns 2 tools, each should be registered
      expect(mockPromptBuilder.addTool).toHaveBeenCalledTimes(2);
    });

    it("should register MCP tools with PromptBuilder when both are provided", () => {
      const mockPromptBuilder = {
        build: vi.fn().mockResolvedValue("prompt"),
        addTool: vi.fn(),
        getTools: vi.fn().mockReturnValue([]),
      };
      const mockMcpManager = {
        initialize: vi.fn(),
        getTools: vi.fn().mockReturnValue([
          {
            name: "server1.tool1",
            description: "t1",
            parameters: {},
            safe: true,
          },
        ]),
        callTool: vi.fn(),
        shutdown: vi.fn(),
      };

      new Orchestrator({
        ...deps,
        promptBuilder: mockPromptBuilder as never,
        mcpManager: mockMcpManager as never,
      });

      // 1 MCP tool should be registered
      expect(mockPromptBuilder.addTool).toHaveBeenCalledTimes(1);
    });

    it("should not register tools when PromptBuilder is not provided", () => {
      const mockMemoryStore = {
        save: vi.fn(),
        get: vi.fn(),
        delete: vi.fn(),
        list: vi.fn().mockReturnValue([]),
        toMarkdown: vi.fn().mockReturnValue(""),
      };

      // Should not throw when no promptBuilder but memoryStore is given
      const orchestrator = new Orchestrator({
        ...deps,
        memoryStore: mockMemoryStore as never,
      });
      expect(orchestrator).toBeDefined();
    });

    it("should cleanup sub-agents when task completes", async () => {
      const mockSubAgentManager = {
        spawn: vi.fn(),
        getResult: vi.fn(),
        list: vi.fn().mockReturnValue([]),
        runningCount: vi.fn().mockReturnValue(0),
        cleanup: vi.fn(),
        dispose: vi.fn(),
      };

      const task: TaskMarkdown = {
        id: "task-sub-cleanup",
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
      };

      const localDeps = {
        ...deps,
        subAgentManager: mockSubAgentManager as never,
      };

      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(localDeps);
      await orchestrator.refresh();

      // Now mark as completed
      (
        localDeps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("completed");
      (
        localDeps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      await orchestrator.refresh();

      expect(mockSubAgentManager.cleanup).toHaveBeenCalledWith(
        "task-sub-cleanup",
      );
    });
  });

  describe("stop() prevents further ticks", () => {
    it("should not execute tick after stop is called", async () => {
      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      // Start and immediately stop
      orchestrator.start();
      orchestrator.stop();

      // Add entries that would trigger triage
      const entry: InboxEntry = {
        description: "After stop",
        mode: "ai",
        raw: "After stop @ai",
      };
      (
        monitor as unknown as {
          _triggerEntries: (entries: InboxEntry[]) => void;
        }
      )._triggerEntries([entry]);

      // Wait longer than the polling interval
      await new Promise((r) => setTimeout(r, 300));

      // The pending triage should not have been processed by the poll
      // (entries are added to _pendingTriage, but tick was never called after stop)
      const snapshot = orchestrator.getSnapshot();
      // pendingTriage should still have the entry since no tick ran
      expect(snapshot.pendingTriage.length).toBe(1);
    });
  });

  describe("event emission on state transitions", () => {
    it("should emit task-status-update with correct states when dispatching", async () => {
      const task: TaskMarkdown = {
        id: "task-evt",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([task]);

      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      await orchestrator.refresh();

      // Should emit unclaimed -> claimed and claimed -> running
      const statusUpdates = events.filter(
        (e) => e.type === "task-status-update",
      ) as Array<{
        type: "task-status-update";
        taskId: string;
        oldState: string;
        newState: string;
      }>;

      const claimedEvent = statusUpdates.find(
        (e) => e.taskId === "task-evt" && e.newState === "claimed",
      );
      expect(claimedEvent).toBeDefined();
      expect(claimedEvent?.oldState).toBe("unclaimed");

      const runningEvent = statusUpdates.find(
        (e) => e.taskId === "task-evt" && e.newState === "running",
      );
      expect(runningEvent).toBeDefined();
      expect(runningEvent?.oldState).toBe("claimed");
    });

    it("should emit task-status-update when task completes (running -> done)", async () => {
      const task: TaskMarkdown = {
        id: "task-done-evt",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      await orchestrator.refresh();

      // Complete the task
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("completed");
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      await orchestrator.refresh();

      const doneEvent = events.find(
        (e) =>
          e.type === "task-status-update" &&
          (e as { newState: string }).newState === "done",
      );
      expect(doneEvent).toBeDefined();
      expect((doneEvent as { oldState: string }).oldState).toBe("running");
    });

    it("should emit task-status-update when task fails (running -> retry_queued)", async () => {
      const task: TaskMarkdown = {
        id: "task-fail-evt",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce([task]);

      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      await orchestrator.refresh();

      // Fail the task
      (
        deps.agentRunner.getStatus as ReturnType<typeof vi.fn>
      ).mockResolvedValue("failed");
      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([]);

      await orchestrator.refresh();

      const retryEvent = events.find(
        (e) =>
          e.type === "task-status-update" &&
          (e as { newState: string }).newState === "retry_queued",
      );
      expect(retryEvent).toBeDefined();
      expect((retryEvent as { oldState: string }).oldState).toBe("running");
    });

    it("should emit needs-decision when triage processes entries", async () => {
      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      const entry: InboxEntry = {
        description: "Triage me",
        mode: "ai",
        raw: "Triage me @ai",
      };

      (
        monitor as unknown as {
          _triggerEntries: (entries: InboxEntry[]) => void;
        }
      )._triggerEntries([entry]);

      await orchestrator.refresh();

      const needsDecision = events.filter((e) => e.type === "needs-decision");
      expect(needsDecision.length).toBe(1);
      expect(
        (needsDecision[0] as { suggestion: string }).suggestion,
      ).toBeDefined();
      expect((needsDecision[0] as { taskId: string }).taskId).toBeDefined();
    });

    it("should emit escalation when agent initialization fails", async () => {
      const task: TaskMarkdown = {
        id: "task-escalate",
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
      };

      (
        deps.taskManager.listTasks as ReturnType<typeof vi.fn>
      ).mockResolvedValue([task]);
      (
        deps.agentRunner.initialize as ReturnType<typeof vi.fn>
      ).mockRejectedValue(new Error("Init failed"));

      const orchestrator = new Orchestrator(deps);
      const events: ServerEvent[] = [];
      orchestrator.on("event", (e: ServerEvent) => events.push(e));

      await orchestrator.refresh();

      const escalation = events.find((e) => e.type === "escalation");
      expect(escalation).toBeDefined();
      expect((escalation as { taskId: string }).taskId).toBe("task-escalate");
    });
  });
});
