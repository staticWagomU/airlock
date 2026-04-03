import type { ServerEvent } from "@symphony/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AmbientMonitor } from "../ambient-monitor.js";
import { Orchestrator, type OrchestratorDeps } from "../orchestrator.js";
import type { PacketTaskRuntimeHints } from "../packet-task-runtime.js";
import {
  createMockAgentRunner,
  createMockMonitor,
  createMockTaskManager,
  createMockTriage,
  createMockWorkspaceManager,
  defaultConfig,
  makeTask,
} from "./test-helpers.js";

// Mock readPacketTaskRuntimeHints to return controlled packet data
vi.mock("../packet-task-runtime.js", async (importOriginal) => {
  const original =
    (await importOriginal()) as typeof import("../packet-task-runtime.js");
  return {
    ...original,
    readPacketTaskRuntimeHints: vi.fn().mockResolvedValue(null),
  };
});

import { readPacketTaskRuntimeHints } from "../packet-task-runtime.js";
const mockReadHints = readPacketTaskRuntimeHints as ReturnType<typeof vi.fn>;

/** Drain fire-and-forget microtasks (workerAttempt is not awaited by dispatch). */
const drainAsync = () => new Promise<void>((r) => setTimeout(r, 50));

describe("Orchestrator PermissionGuard integration", () => {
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
    mockReadHints.mockResolvedValue(null);
  });

  it("should emit PermissionGuard log when packet runtime hints are present", async () => {
    const packetTask = makeTask({
      id: "pkt-001",
      source_line: "[packet:abc123] Write code",
      state: "unclaimed",
    });

    // Return packet hints with restricted permissions
    const hints: PacketTaskRuntimeHints = {
      body: "",
      filesystem: "workspace_write",
      network: "limited",
      git: "read_only",
      allowedTools: ["claude_code", "tests"],
    };
    mockReadHints.mockResolvedValue(hints);

    (deps.taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue([
      packetTask,
    ]);

    const events: ServerEvent[] = [];
    const orchestrator = new Orchestrator(deps);
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    await orchestrator.refresh();
    await drainAsync();

    // Expect PermissionGuard log event
    const guardLogs = events.filter(
      (e) =>
        e.type === "agent-log-stream" &&
        (e as { message?: string }).message?.includes("PermissionGuard created"),
    );
    expect(guardLogs.length).toBe(1);
    const msg = (guardLogs[0] as { message: string }).message;
    expect(msg).toContain("network=limited");
    expect(msg).toContain("git=read_only");
    expect(msg).toContain("claude_code");
    expect(msg).toContain("tests");
  });

  it("should NOT emit PermissionGuard log when no packet hints are present", async () => {
    const normalTask = makeTask({
      id: "normal-001",
      source_line: "Regular task without packet",
      state: "unclaimed",
    });

    mockReadHints.mockResolvedValue(null);

    (deps.taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue([
      normalTask,
    ]);

    const events: ServerEvent[] = [];
    const orchestrator = new Orchestrator(deps);
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    await orchestrator.refresh();
    await drainAsync();

    // No PermissionGuard events for non-packet tasks
    const guardLogs = events.filter(
      (e) =>
        e.type === "agent-log-stream" &&
        (e as { message?: string }).message?.includes("PermissionGuard"),
    );
    expect(guardLogs.length).toBe(0);
  });

  it("should dispatch task normally even with restrictive permissions", async () => {
    const packetTask = makeTask({
      id: "pkt-002",
      source_line: "[packet:def456] Read-only task",
      state: "unclaimed",
    });

    const hints: PacketTaskRuntimeHints = {
      body: "",
      filesystem: "read_only",
      network: "normal",
      git: "read_only",
      allowedTools: ["tests"],
    };
    mockReadHints.mockResolvedValue(hints);

    (deps.taskManager.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue([
      packetTask,
    ]);

    const events: ServerEvent[] = [];
    const orchestrator = new Orchestrator(deps);
    orchestrator.on("event", (e: ServerEvent) => events.push(e));

    await orchestrator.refresh();
    await drainAsync();

    // Task should progress to running
    const runningEvents = events.filter(
      (e) =>
        e.type === "task-status-update" &&
        e.taskId === "pkt-002" &&
        (e as { newState?: string }).newState === "running",
    );
    expect(runningEvents.length).toBe(1);
  });
});
