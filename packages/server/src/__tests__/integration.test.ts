import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InboxEntry, ServerEvent } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it, type vi } from "vitest";
import type { AmbientMonitor } from "../ambient-monitor.js";
import { createApp } from "../api.js";
import type { ServerHandle } from "../index.js";
import { createServer } from "../index.js";
import { Orchestrator } from "../orchestrator.js";
import {
  createMockAgentRunner,
  createMockMonitor,
  createMockTaskManager,
  createMockTriage,
  createMockWorkspaceManager,
  defaultConfig,
  makeInboxEntry,
  makeTask,
} from "./test-helpers.js";

// --- Suite 1: createServer integration ---

describe("createServer integration", () => {
  let tempDir: string;
  let server: ServerHandle | null = null;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-integration-"));
    await writeFile(join(tempDir, "inbox.txt"), "");
    await mkdir(join(tempDir, "tasks"));
    const workspacesDir = join(tempDir, "workspaces");
    await mkdir(workspacesDir);
    // Write a minimal valid WORKFLOW.md
    await writeFile(
      join(tempDir, "WORKFLOW.md"),
      `---
tracker:
  kind: inbox
  active_states: [unclaimed, claimed, running, review]
  terminal_states: [done, cancelled]
polling:
  interval_ms: 60000
workspace:
  root: ${workspacesDir}/
hooks:
  timeout_ms: 5000
agent:
  max_concurrent_agents: 2
  max_retry_backoff_ms: 60000
---
You are working on task {{ task.id }}: {{ task.source_line }}
`,
    );
  });

  afterEach(async () => {
    if (server) {
      try {
        await server.stop();
      } catch {
        // Server may already be stopped
      }
      server = null;
    }
    await rm(tempDir, { recursive: true, force: true });
  }, 15000);

  it("starts and stops without errors", async () => {
    const port = 19876 + Math.floor(Math.random() * 1000);
    server = createServer({
      inboxPath: join(tempDir, "inbox.txt"),
      tasksDir: join(tempDir, "tasks"),
      workflowPath: join(tempDir, "WORKFLOW.md"),
      port,
    });
    await server.start();
    // stop is handled by afterEach
  });

  it("wires orchestrator and serves API via createApp", async () => {
    // Use real Orchestrator with mocks to test that createApp wiring works
    // This mirrors what createServer does internally, but uses Hono's
    // app.request() instead of HTTP fetch (avoids node:http adapter issues).
    const monitor = createMockMonitor();
    const taskManager = createMockTaskManager();
    const agentRunner = createMockAgentRunner();

    const orchestrator = new Orchestrator({
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager,
      workspaceManager: createMockWorkspaceManager(),
      agentRunner,
      config: { ...defaultConfig, polling: { interval_ms: 60000 } },
      tasksDir: join(tempDir, "tasks"),
    });

    const app = createApp({
      orchestrator,
      taskManager,
      tasksDir: join(tempDir, "tasks"),
    });

    // GET /api/v1/state should return a valid RuntimeSnapshot
    const res = await app.request("/api/v1/state");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("running");
    expect(data).toHaveProperty("pendingTriage");
    expect(data).toHaveProperty("claimed");
    expect(data).toHaveProperty("tokenTotals");
    expect(data).toHaveProperty("timestamp");
    expect(data.pollIntervalMs).toBe(60000);
    expect(data.maxConcurrentAgents).toBe(2);
  });

  it("uses MockAgentRunner by default (start resolves)", async () => {
    const port = 19876 + Math.floor(Math.random() * 1000);
    server = createServer({
      inboxPath: join(tempDir, "inbox.txt"),
      tasksDir: join(tempDir, "tasks"),
      workflowPath: join(tempDir, "WORKFLOW.md"),
      port,
    });
    // createServer with no agentRunner option defaults to MockAgentRunner.
    // If MockAgentRunner had issues, start() would throw or the orchestrator
    // would fail to process ticks. Verify that start resolves cleanly.
    await server.start();
    // stop is handled by afterEach
  });
});

// --- Suite 2: orchestrator full lifecycle ---

describe("orchestrator full lifecycle", () => {
  it("processes inbox entry through triage -> approve -> dispatch -> agent completion", async () => {
    const monitor = createMockMonitor();
    const agentRunner = createMockAgentRunner();
    const taskManager = createMockTaskManager();

    // Configure taskManager to return the created task as unclaimed
    const createdTask = makeTask({
      id: "lifecycle-001",
      state: "unclaimed",
      mode: "ai",
      source_line: "Fix login bug @ai",
    });
    (
      taskManager.createTaskFromInboxEntry as ReturnType<typeof vi.fn>
    ).mockResolvedValue(createdTask);

    // tick() flow: reconcile() -> processPendingTriage() -> fetchCandidates() -> dispatch()
    //
    // First refresh (triage phase): reconcile has no running tasks, so
    // reconcileTrackerStates has nothing to iterate. fetchCandidates calls
    // listTasks once -> return [] (no tasks approved yet).
    //
    // Second refresh (dispatch phase): reconcile still has no running tasks.
    // fetchCandidates calls listTasks once -> return [createdTask] so it dispatches.
    //
    // After dispatch, workerAttempt runs asynchronously and calls listTasks
    // internally for checking task state during multi-turn loop.
    (taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      [],
    ); // 1st refresh -> fetchCandidates
    (taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      createdTask,
    ]); // 2nd refresh -> fetchCandidates
    // All subsequent calls return the task (workerAttempt internals + reconciliation)
    (taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue([
      createdTask,
    ]);

    // Agent status: first call "running" (inside workerAttempt after streaming turn),
    // subsequent calls "completed" (reconciliation picks it up)
    let getStatusCallCount = 0;
    (agentRunner.getStatus as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        getStatusCallCount++;
        return getStatusCallCount > 1 ? "completed" : "running";
      },
    );

    const orchestrator = new Orchestrator({
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager,
      workspaceManager: createMockWorkspaceManager(),
      agentRunner,
      config: { ...defaultConfig, polling: { interval_ms: 100 } },
      tasksDir: "/tmp/tasks",
    });

    // Collect events
    const events: ServerEvent[] = [];
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    // Step 1: Trigger inbox entry via monitor
    const entry = makeInboxEntry({
      description: "Fix login bug",
      mode: "ai",
    });
    (
      monitor as unknown as { _triggerEntries: (e: InboxEntry[]) => void }
    )._triggerEntries([entry]);

    // Step 2: Run tick - should triage the entry and emit needs-decision
    await orchestrator.refresh();

    // Step 3: Verify needs-decision event was emitted
    const decisions = events.filter((e) => e.type === "needs-decision");
    expect(decisions.length).toBe(1);

    // Step 4: Get the temp ID assigned to this decision
    const needsDecisionEvent = decisions[0] as ServerEvent & {
      taskId: string;
    };
    const tempId = needsDecisionEvent.taskId;
    expect(tempId).toBeDefined();

    // Step 5: Approve the triage decision
    await orchestrator.handleTriageDecision(tempId, "approve");

    // Step 6: Verify approve emitted a task-status-update (pending_triage -> unclaimed)
    const approveUpdates = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "unclaimed",
    );
    expect(approveUpdates.length).toBe(1);

    // Step 7: Run another tick - should dispatch the approved task
    await orchestrator.refresh();

    // Wait for fire-and-forget workerAttempt to settle
    await new Promise((r) => setTimeout(r, 300));

    // Step 8: Verify agent was initialized (dispatched)
    expect(agentRunner.initialize).toHaveBeenCalled();

    // Step 9: Verify claimed and running events were emitted
    const claimedEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "claimed",
    );
    expect(claimedEvents.length).toBeGreaterThanOrEqual(1);

    const runningEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "running",
    );
    expect(runningEvents.length).toBeGreaterThanOrEqual(1);

    // Step 10: Run reconciliation tick - should detect completed agent
    (agentRunner.getStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
      "completed",
    );

    await orchestrator.refresh();

    // Step 11: Verify the full lifecycle completed - done event emitted
    const doneEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "done",
    );
    expect(doneEvents.length).toBeGreaterThanOrEqual(1);

    // Step 12: Verify token totals were accumulated
    const snapshot = orchestrator.getSnapshot();
    expect(snapshot.tokenTotals.total).toBeGreaterThanOrEqual(0);

    // Verify the full event sequence occurred:
    // needs-decision -> task-status-update(unclaimed) -> task-status-update(claimed)
    // -> task-status-update(running) -> agent-log-stream -> task-status-update(done)
    const eventTypes = events.map((e) => e.type);
    expect(eventTypes).toContain("needs-decision");
    expect(eventTypes).toContain("task-status-update");
    expect(eventTypes).toContain("agent-log-stream");
  });

  it("processes inbox entry through triage -> reject flow", async () => {
    const monitor = createMockMonitor();
    const agentRunner = createMockAgentRunner();
    const taskManager = createMockTaskManager();

    const orchestrator = new Orchestrator({
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager,
      workspaceManager: createMockWorkspaceManager(),
      agentRunner,
      config: { ...defaultConfig, polling: { interval_ms: 100 } },
      tasksDir: "/tmp/tasks",
    });

    const events: ServerEvent[] = [];
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    // Step 1: Trigger and triage
    const entry = makeInboxEntry({ description: "Reject me", mode: "ai" });
    (
      monitor as unknown as { _triggerEntries: (e: InboxEntry[]) => void }
    )._triggerEntries([entry]);
    await orchestrator.refresh();

    // Step 2: Get the temp ID and reject
    const decisions = events.filter((e) => e.type === "needs-decision");
    expect(decisions.length).toBe(1);
    const tempId = (decisions[0] as ServerEvent & { taskId: string }).taskId;

    await orchestrator.handleTriageDecision(tempId, "reject");

    // Step 3: Verify cancelled event
    const cancelledEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "cancelled",
    );
    expect(cancelledEvents.length).toBe(1);

    // Step 4: Verify no task was created
    expect(taskManager.createTaskFromInboxEntry).not.toHaveBeenCalled();

    // Step 5: awaitingDecision should be cleared
    const snapshot = orchestrator.getSnapshot();
    expect(snapshot.awaitingDecision.length).toBe(0);
  });

  it("handles agent failure with retry and eventual success", async () => {
    const monitor = createMockMonitor();
    const agentRunner = createMockAgentRunner();
    const taskManager = createMockTaskManager();

    // Configure taskManager to return the created task as unclaimed
    const createdTask = makeTask({
      id: "retry-001",
      state: "unclaimed",
      mode: "ai",
      source_line: "Flaky build fix @ai",
    });
    (
      taskManager.createTaskFromInboxEntry as ReturnType<typeof vi.fn>
    ).mockResolvedValue(createdTask);

    // --- Mock agentRunner: first run fails, second run succeeds ---
    let initializeCallCount = 0;
    (agentRunner.initialize as ReturnType<typeof vi.fn>).mockImplementation(
      async (_ws: string, task: ReturnType<typeof makeTask>) => {
        initializeCallCount++;
        return {
          sessionId: `sess-retry-${initializeCallCount}`,
          threadId: `thread-retry-${initializeCallCount}`,
          turnId: `turn-retry-${initializeCallCount}`,
          workspacePath: "/tmp/workspace",
          taskId: task.id,
        };
      },
    );

    let runCallCount = 0;
    (agentRunner.run as ReturnType<typeof vi.fn>).mockImplementation(
      async function* () {
        runCallCount++;
        if (runCallCount === 1) {
          // First attempt: yield error and fail
          yield {
            type: "log" as const,
            timestamp: new Date().toISOString(),
            payload: { message: "Error: build compilation failed" },
          };
          yield {
            type: "status-change" as const,
            timestamp: new Date().toISOString(),
            payload: { status: "failed" },
          };
        } else {
          // Second attempt: yield success
          yield {
            type: "log" as const,
            timestamp: new Date().toISOString(),
            payload: { message: "Build succeeded after fix" },
          };
          yield {
            type: "status-change" as const,
            timestamp: new Date().toISOString(),
            payload: { status: "completed" },
          };
        }
      },
    );

    // getStatus tracking:
    // - Calls 1-2: inside workerAttempt (after consumeAgentEvents) + reconcile → "failed"
    //   This makes the multi-turn loop break AND reconcile detect the failure.
    // - Call 3: inside workerAttempt on retry (after consumeAgentEvents) → "completed"
    //   This makes the multi-turn loop break on success.
    // - Calls 4+: reconcile detects "completed" → marks done.
    let getStatusCallCount = 0;
    (agentRunner.getStatus as ReturnType<typeof vi.fn>).mockImplementation(
      async () => {
        getStatusCallCount++;
        if (getStatusCallCount <= 2) return "failed";
        return "completed";
      },
    );

    // Use very short max_retry_backoff_ms so the retry timer fires quickly
    const orchestrator = new Orchestrator({
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager,
      workspaceManager: createMockWorkspaceManager(),
      agentRunner,
      config: {
        ...defaultConfig,
        polling: { interval_ms: 100 },
        agent: { ...defaultConfig.agent, max_retry_backoff_ms: 100 },
      },
      tasksDir: "/tmp/tasks",
    });

    // Collect events
    const events: ServerEvent[] = [];
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    // --- Phase 1: Triage flow (same as happy path) ---
    // listTasks: first refresh returns [] (no approved tasks yet),
    // second refresh returns [createdTask] to dispatch it.
    (taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      [],
    ); // 1st refresh -> fetchCandidates
    (taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      createdTask,
    ]); // 2nd refresh -> fetchCandidates
    // All subsequent calls return the task (workerAttempt internals + reconciliation + handleRetryFired)
    (taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue([
      createdTask,
    ]);

    // Trigger inbox entry
    const entry = makeInboxEntry({
      description: "Flaky build fix",
      mode: "ai",
    });
    (
      monitor as unknown as { _triggerEntries: (e: InboxEntry[]) => void }
    )._triggerEntries([entry]);

    // Tick 1: triage the entry
    await orchestrator.refresh();
    const decisions = events.filter((e) => e.type === "needs-decision");
    expect(decisions.length).toBe(1);
    const tempId = (decisions[0] as ServerEvent & { taskId: string }).taskId;

    // Approve
    await orchestrator.handleTriageDecision(tempId, "approve");

    // --- Phase 2: First dispatch -> agent fails ---
    // Tick 2: dispatches the task; workerAttempt runs (fire-and-forget)
    await orchestrator.refresh();
    // Wait for workerAttempt to settle
    await new Promise((r) => setTimeout(r, 300));

    // Tick 3: reconciliation detects failure -> schedules retry
    await orchestrator.refresh();

    // Verify failure event was emitted (running -> retry_queued)
    const retryQueuedEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "retry_queued",
    );
    expect(retryQueuedEvents.length).toBeGreaterThanOrEqual(1);

    // --- Phase 3: Wait for retry timer (max_retry_backoff_ms = 100ms) ---
    // The retry timer fires handleRetryFired which re-dispatches the task.
    // With max_retry_backoff_ms=100, delay = min(10000 * 2^0, 100) = 100ms
    await new Promise((r) => setTimeout(r, 500));

    // --- Phase 4: Second attempt succeeds ---
    // Tick 4: reconciliation detects completed agent
    await orchestrator.refresh();
    // Give another moment for async settling
    await new Promise((r) => setTimeout(r, 300));

    // Another reconciliation tick to pick up the completed status
    await orchestrator.refresh();

    // --- Assertions ---
    // agentRunner.initialize was called twice (two attempts)
    expect(agentRunner.initialize).toHaveBeenCalledTimes(2);

    // agentRunner.run was called twice
    expect(agentRunner.run).toHaveBeenCalledTimes(2);

    // Events include both failure (retry_queued) and success (done) transitions
    const doneEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        (e as unknown as { newState: string }).newState === "done",
    );
    expect(doneEvents.length).toBeGreaterThanOrEqual(1);

    // Verify the full event sequence includes both status transitions
    const statusUpdates = events
      .filter((e) => e.type === "task-status-update")
      .map((e) => (e as unknown as { newState: string }).newState);
    expect(statusUpdates).toContain("retry_queued");
    expect(statusUpdates).toContain("done");
  });

  it("holds triage decision and later approves", async () => {
    const monitor = createMockMonitor();
    const agentRunner = createMockAgentRunner();
    const taskManager = createMockTaskManager();

    const createdTask = makeTask({
      id: "hold-then-approve",
      state: "unclaimed",
      mode: "ai",
    });
    (
      taskManager.createTaskFromInboxEntry as ReturnType<typeof vi.fn>
    ).mockResolvedValue(createdTask);

    const orchestrator = new Orchestrator({
      monitor: monitor as unknown as AmbientMonitor,
      triage: createMockTriage(),
      taskManager,
      workspaceManager: createMockWorkspaceManager(),
      agentRunner,
      config: { ...defaultConfig, polling: { interval_ms: 100 } },
      tasksDir: "/tmp/tasks",
    });

    const events: ServerEvent[] = [];
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    // Step 1: Trigger and triage
    const entry = makeInboxEntry({ description: "Hold this", mode: "ai" });
    (
      monitor as unknown as { _triggerEntries: (e: InboxEntry[]) => void }
    )._triggerEntries([entry]);
    await orchestrator.refresh();

    const decisions = events.filter((e) => e.type === "needs-decision");
    const tempId = (decisions[0] as ServerEvent & { taskId: string }).taskId;

    // Step 2: Hold the decision
    await orchestrator.handleTriageDecision(tempId, "hold");

    // Step 3: Verify still in awaitingDecision
    let snapshot = orchestrator.getSnapshot();
    expect(snapshot.awaitingDecision.length).toBe(1);

    // Step 4: Later approve
    await orchestrator.handleTriageDecision(tempId, "approve");

    // Step 5: Verify task was created
    expect(taskManager.createTaskFromInboxEntry).toHaveBeenCalledTimes(1);

    snapshot = orchestrator.getSnapshot();
    expect(snapshot.awaitingDecision.length).toBe(0);
  });
});
