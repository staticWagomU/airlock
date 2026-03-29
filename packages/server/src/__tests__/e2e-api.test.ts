import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ServerEvent } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { ServerHandle } from "../index.js";
import { createServer } from "../index.js";

// --- Helpers ---

/**
 * Connect a WebSocket client to the server and accumulate messages.
 */
function connectWs(port: number): Promise<{
  ws: WebSocket;
  messages: ServerEvent[];
  close: () => void;
}> {
  return new Promise((resolve, reject) => {
    const messages: ServerEvent[] = [];
    const ws = new WebSocket(`ws://localhost:${port}`);
    ws.on("message", (data) => {
      messages.push(JSON.parse(data.toString()));
    });
    ws.on("open", () => resolve({ ws, messages, close: () => ws.close() }));
    ws.on("error", reject);
  });
}

/**
 * Poll until the assertion function passes, or throw after timeout.
 */
async function waitFor(fn: () => void, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      fn();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  fn(); // Final attempt — let it throw
}

// --- Suite 1: REST API Contract Tests ---

describe("E2E: REST API", () => {
  let tempDir: string;
  let server: ServerHandle;
  let port: number;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-e2e-api-"));
    const tasksDir = join(tempDir, "tasks");
    await mkdir(tasksDir);
    const workspacesDir = join(tempDir, "workspaces");
    await mkdir(workspacesDir);
    const inboxPath = join(tempDir, "inbox.txt");
    await writeFile(inboxPath, "");
    const workflowPath = join(tempDir, "WORKFLOW.md");
    await writeFile(
      workflowPath,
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

    port = 19000 + Math.floor(Math.random() * 1000);
    server = createServer({ inboxPath, tasksDir, workflowPath, port });
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
    await rm(tempDir, { recursive: true, force: true });
  }, 15000);

  it("GET /api/v1/state returns RuntimeSnapshot shape", async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/state`);
    expect(res.status).toBe(200);

    const data = await res.json();
    // Verify RuntimeSnapshot required fields
    expect(data).toHaveProperty("running");
    expect(data).toHaveProperty("claimed");
    expect(data).toHaveProperty("retryAttempts");
    expect(data).toHaveProperty("pendingTriage");
    expect(data).toHaveProperty("awaitingDecision");
    expect(data).toHaveProperty("tokenTotals");
    expect(data).toHaveProperty("completed");
    expect(data).toHaveProperty("timestamp");
    expect(data).toHaveProperty("pollIntervalMs");
    expect(data).toHaveProperty("maxConcurrentAgents");
    expect(data.pollIntervalMs).toBe(60000);
    expect(data.maxConcurrentAgents).toBe(2);
  });

  it("GET /api/v1/tasks returns empty task list initially", async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/tasks`);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data).toEqual({ tasks: [] });
  });

  it("POST /api/v1/tasks/:id/approve returns 404 for unknown task", async () => {
    const res = await fetch(
      `http://localhost:${port}/api/v1/tasks/nonexistent/approve`,
      { method: "POST" },
    );
    expect(res.status).toBe(404);

    const data = await res.json();
    expect(data).toHaveProperty("error");
    expect(data.error).toContain("No pending decision");
  });

  it("POST /api/v1/tasks/:id/reject returns 404 for unknown task", async () => {
    const res = await fetch(
      `http://localhost:${port}/api/v1/tasks/nonexistent/reject`,
      { method: "POST" },
    );
    expect(res.status).toBe(404);

    const data = await res.json();
    expect(data).toHaveProperty("error");
    expect(data.error).toContain("No pending decision");
  });

  it("POST /api/v1/tasks/:id/hold returns 404 for unknown task", async () => {
    const res = await fetch(
      `http://localhost:${port}/api/v1/tasks/nonexistent/hold`,
      { method: "POST" },
    );
    expect(res.status).toBe(404);

    const data = await res.json();
    expect(data).toHaveProperty("error");
    expect(data.error).toContain("No pending decision");
  });

  it("POST /api/v1/refresh returns 202", async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/refresh`, {
      method: "POST",
    });
    expect(res.status).toBe(202);

    const data = await res.json();
    expect(data).toEqual({ ok: true });
  });
});

// --- Suite 2: WebSocket Event Flow Tests ---

describe("E2E: WebSocket Events", () => {
  let tempDir: string;
  let server: ServerHandle;
  let port: number;
  let inboxPath: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-e2e-ws-"));
    const tasksDir = join(tempDir, "tasks");
    await mkdir(tasksDir);
    const workspacesDir = join(tempDir, "workspaces");
    await mkdir(workspacesDir);
    inboxPath = join(tempDir, "inbox.txt");
    await writeFile(inboxPath, "");
    const workflowPath = join(tempDir, "WORKFLOW.md");
    await writeFile(
      workflowPath,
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

    port = 20000 + Math.floor(Math.random() * 1000);
    server = createServer({ inboxPath, tasksDir, workflowPath, port });
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
    await rm(tempDir, { recursive: true, force: true });
  }, 15000);

  it("receives orchestrator events via WebSocket after connecting", async () => {
    // The default heartbeat interval is 30s (too long for a test), so we
    // verify the WS pipeline works by triggering a needs-decision event
    // through an inbox entry + refresh cycle. The heartbeat-summary broadcast
    // wiring is already covered by ws-server.test.ts unit tests.
    const { messages, close } = await connectWs(port);

    try {
      // Write an inbox entry to trigger triage -> needs-decision event
      await writeFile(inboxPath, "Fix login bug @ai\n");

      // Wait for the AmbientMonitor debounce (300ms) then trigger refresh
      await new Promise((r) => setTimeout(r, 500));
      const refreshRes = await fetch(
        `http://localhost:${port}/api/v1/refresh`,
        { method: "POST" },
      );
      expect(refreshRes.status).toBe(202);

      // Wait for a broadcast event on WS
      await waitFor(() => {
        const hasEvent = messages.some(
          (m) =>
            m.type === "needs-decision" || m.type === "heartbeat-summary",
        );
        expect(hasEvent).toBe(true);
      });
    } finally {
      close();
    }
  });

  it("receives needs-decision when inbox entry is triaged", async () => {
    const { messages, close } = await connectWs(port);

    try {
      // Write an entry to inbox.txt — the AmbientMonitor watches it
      await writeFile(inboxPath, "Add unit tests @ai\n");

      // Trigger a refresh so the orchestrator runs its tick and triages
      // Need a small delay for AmbientMonitor's debounce to fire (300ms)
      await new Promise((r) => setTimeout(r, 500));
      await fetch(`http://localhost:${port}/api/v1/refresh`, {
        method: "POST",
      });

      // Wait for the needs-decision event on WS
      await waitFor(() => {
        const decisions = messages.filter((m) => m.type === "needs-decision");
        expect(decisions.length).toBeGreaterThanOrEqual(1);
        const event = decisions[0] as ServerEvent & {
          taskId: string;
          entry: { description: string };
        };
        expect(event.taskId).toBeDefined();
        expect(event.entry).toBeDefined();
      });
    } finally {
      close();
    }
  });
});

// --- Suite 3: Full Flow: Triage -> Approve -> Status Update ---

describe("E2E: Full Triage Flow", () => {
  let tempDir: string;
  let server: ServerHandle;
  let port: number;
  let inboxPath: string;
  let tasksDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-e2e-flow-"));
    tasksDir = join(tempDir, "tasks");
    await mkdir(tasksDir);
    const workspacesDir = join(tempDir, "workspaces");
    await mkdir(workspacesDir);
    inboxPath = join(tempDir, "inbox.txt");
    await writeFile(inboxPath, "");
    const workflowPath = join(tempDir, "WORKFLOW.md");
    await writeFile(
      workflowPath,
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

    port = 21000 + Math.floor(Math.random() * 1000);
    server = createServer({ inboxPath, tasksDir, workflowPath, port });
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
    await rm(tempDir, { recursive: true, force: true });
  }, 15000);

  it("triages inbox entry, approves via REST, receives status update on WS", async () => {
    const { messages, close } = await connectWs(port);

    try {
      // Step 1: Write an inbox entry to trigger the monitor
      await writeFile(inboxPath, "Implement feature X @ai\n");

      // Step 2: Wait for debounce (300ms) then trigger refresh
      await new Promise((r) => setTimeout(r, 500));
      await fetch(`http://localhost:${port}/api/v1/refresh`, {
        method: "POST",
      });

      // Step 3: Wait for needs-decision event on WebSocket
      let taskId: string | undefined;
      await waitFor(() => {
        const decisions = messages.filter((m) => m.type === "needs-decision");
        expect(decisions.length).toBeGreaterThanOrEqual(1);
        taskId = (decisions[0] as ServerEvent & { taskId: string }).taskId;
        expect(taskId).toBeDefined();
      });

      // Step 4: Approve via REST API
      const approveRes = await fetch(
        `http://localhost:${port}/api/v1/tasks/${taskId}/approve`,
        { method: "POST" },
      );
      expect(approveRes.status).toBe(200);
      const approveData = await approveRes.json();
      expect(approveData).toEqual({ ok: true });

      // Step 5: Wait for task-status-update on WebSocket (pending_triage -> unclaimed)
      await waitFor(() => {
        const statusUpdates = messages.filter(
          (m) => m.type === "task-status-update",
        );
        expect(statusUpdates.length).toBeGreaterThanOrEqual(1);
        const unclaimed = statusUpdates.find(
          (m) =>
            (m as unknown as { newState: string }).newState === "unclaimed",
        );
        expect(unclaimed).toBeDefined();
      });

      // Step 6: Verify GET /api/v1/state reflects the changes
      const stateRes = await fetch(`http://localhost:${port}/api/v1/state`);
      expect(stateRes.status).toBe(200);
      const state = await stateRes.json();
      // After approve, awaitingDecision should be empty
      expect(state.awaitingDecision).toEqual([]);
    } finally {
      close();
    }
  });

  it("triages inbox entry, rejects via REST, receives cancelled status on WS", async () => {
    const { messages, close } = await connectWs(port);

    try {
      // Step 1: Write an inbox entry
      await writeFile(inboxPath, "Remove dead code @ai\n");

      // Step 2: Wait for debounce then trigger refresh
      await new Promise((r) => setTimeout(r, 500));
      await fetch(`http://localhost:${port}/api/v1/refresh`, {
        method: "POST",
      });

      // Step 3: Wait for needs-decision
      let taskId: string | undefined;
      await waitFor(() => {
        const decisions = messages.filter((m) => m.type === "needs-decision");
        expect(decisions.length).toBeGreaterThanOrEqual(1);
        taskId = (decisions[0] as ServerEvent & { taskId: string }).taskId;
      });

      // Step 4: Reject via REST API
      const rejectRes = await fetch(
        `http://localhost:${port}/api/v1/tasks/${taskId}/reject`,
        { method: "POST" },
      );
      expect(rejectRes.status).toBe(200);
      const rejectData = await rejectRes.json();
      expect(rejectData).toEqual({ ok: true });

      // Step 5: Wait for task-status-update (awaiting_decision -> cancelled)
      await waitFor(() => {
        const statusUpdates = messages.filter(
          (m) => m.type === "task-status-update",
        );
        const cancelled = statusUpdates.find(
          (m) =>
            (m as unknown as { newState: string }).newState === "cancelled",
        );
        expect(cancelled).toBeDefined();
      });

      // Step 6: Verify state
      const stateRes = await fetch(`http://localhost:${port}/api/v1/state`);
      const state = await stateRes.json();
      expect(state.awaitingDecision).toEqual([]);
    } finally {
      close();
    }
  });

  it("triages inbox entry, holds via REST, then approves", async () => {
    const { messages, close } = await connectWs(port);

    try {
      // Step 1: Write an inbox entry
      await writeFile(inboxPath, "Refactor auth module @ai\n");

      // Step 2: Wait for debounce then trigger refresh
      await new Promise((r) => setTimeout(r, 500));
      await fetch(`http://localhost:${port}/api/v1/refresh`, {
        method: "POST",
      });

      // Step 3: Wait for needs-decision
      let taskId: string | undefined;
      await waitFor(() => {
        const decisions = messages.filter((m) => m.type === "needs-decision");
        expect(decisions.length).toBeGreaterThanOrEqual(1);
        taskId = (decisions[0] as ServerEvent & { taskId: string }).taskId;
      });

      // Step 4: Hold via REST
      const holdRes = await fetch(
        `http://localhost:${port}/api/v1/tasks/${taskId}/hold`,
        { method: "POST" },
      );
      expect(holdRes.status).toBe(200);
      expect(await holdRes.json()).toEqual({ ok: true });

      // Step 5: Verify still in awaitingDecision via state
      const stateAfterHold = await fetch(
        `http://localhost:${port}/api/v1/state`,
      );
      const holdState = await stateAfterHold.json();
      expect(holdState.awaitingDecision.length).toBe(1);

      // Step 6: Now approve the held task
      const approveRes = await fetch(
        `http://localhost:${port}/api/v1/tasks/${taskId}/approve`,
        { method: "POST" },
      );
      expect(approveRes.status).toBe(200);

      // Step 7: Wait for task-status-update (pending_triage -> unclaimed)
      await waitFor(() => {
        const statusUpdates = messages.filter(
          (m) => m.type === "task-status-update",
        );
        const unclaimed = statusUpdates.find(
          (m) =>
            (m as unknown as { newState: string }).newState === "unclaimed",
        );
        expect(unclaimed).toBeDefined();
      });

      // Step 8: Verify awaitingDecision is now empty
      const stateAfterApprove = await fetch(
        `http://localhost:${port}/api/v1/state`,
      );
      const approveState = await stateAfterApprove.json();
      expect(approveState.awaitingDecision).toEqual([]);
    } finally {
      close();
    }
  });
});
