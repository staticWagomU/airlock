import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ExecutionArtifacts,
  TaskMarkdown,
  TaskPacket,
  TaskStatusUpdate,
} from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractPacketIdFromSourceLine,
  maybeRecordExecutorResultForTaskEvent,
} from "../packet-result-bridge.js";
import { TaskMarkdownManager } from "../task-markdown-manager.js";

function createTaskPacket(overrides: Partial<TaskPacket> = {}): TaskPacket {
  return {
    packetId: "packet-1",
    boundary: "work",
    requester: "work_crew",
    executionTarget: "remote",
    repo: { path: "/tmp/repo" },
    objective: {
      title: "Investigate repo",
      description: "Investigate files",
      successCriteria: [],
    },
    context: {
      summary: "Investigate files",
      relevantFacts: [],
      relatedLinks: [],
    },
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    permissions: {
      filesystem: "workspace_write",
      network: "limited",
      git: "branch_write",
      externalComms: "forbidden",
    },
    tools: {
      allow: ["codex"],
    },
    outputs: {
      requirePatch: true,
      requireSummary: true,
      requireTestResults: false,
    },
    provenance: {
      taskId: "ambient-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

function createTaskMarkdown(
  overrides: Partial<TaskMarkdown> = {},
): TaskMarkdown {
  return {
    id: "task-1",
    source_line: "[packet:packet-1] Investigate repo",
    state: "done",
    mode: "ai",
    repo: "repo",
    host: "remote",
    agent: "",
    priority: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:10:00.000Z",
    workspace: "",
    branch: "",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
    ...overrides,
  };
}

describe("packet-result-bridge", () => {
  let tempDir: string;
  let taskManager: TaskMarkdownManager;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-packet-"));
    taskManager = new TaskMarkdownManager();
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("extracts packet id from source line", () => {
    expect(extractPacketIdFromSourceLine("[packet:packet-1] Task")).toBe(
      "packet-1",
    );
    expect(extractPacketIdFromSourceLine("plain task")).toBeNull();
  });

  it("records executor results for terminal packet-backed tasks", async () => {
    const saveResult = vi.fn();
    const executorQueue = {
      listPackets: vi.fn().mockReturnValue([createTaskPacket()]),
      saveResult,
    };
    const task = createTaskMarkdown({
      source_repo_path: "/Users/test/dev/repo-name",
      branch: "feature/ambient",
    });
    await taskManager.writeTask(
      join(tempDir, "task-task-1.md"),
      task,
      [
        "## Task Packet",
        "",
        "- packet_id: packet-1",
        "- boundary: work",
        "- execution_target: remote",
        "- repo_path: /Users/test/dev/repo-name",
        "- repo_branch: feature/ambient",
        "",
        "## Objective",
        "",
        "Investigate relevant files",
      ].join("\n"),
    );
    const event: TaskStatusUpdate = {
      type: "task-status-update",
      taskId: "task-1",
      oldState: "running",
      newState: "done",
      timestamp: "2026-01-01T00:10:00.000Z",
    };

    await maybeRecordExecutorResultForTaskEvent({
      event,
      executorQueue: executorQueue as never,
      taskManager: taskManager as never,
      tasksDir: tempDir,
    });

    expect(saveResult).toHaveBeenCalledWith(
      expect.objectContaining({
        packetId: "packet-1",
        status: "succeeded",
        boundary: "work",
        executionTarget: "remote",
        summary: expect.stringContaining("/Users/test/dev/repo-name"),
      }),
    );
  });

  it("ignores non-terminal task updates", async () => {
    const saveResult = vi.fn();
    const executorQueue = {
      listPackets: vi.fn().mockReturnValue([createTaskPacket()]),
      saveResult,
    };
    const taskManager = {
      listTasks: vi.fn().mockResolvedValue([createTaskMarkdown()]),
    };
    const event: TaskStatusUpdate = {
      type: "task-status-update",
      taskId: "task-1",
      oldState: "claimed",
      newState: "running",
      timestamp: "2026-01-01T00:05:00.000Z",
    };

    await maybeRecordExecutorResultForTaskEvent({
      event,
      executorQueue: executorQueue as never,
      taskManager: taskManager as never,
      tasksDir: tempDir,
    });

    expect(saveResult).not.toHaveBeenCalled();
  });

  it("uses real artifacts when provided", async () => {
    const saveResult = vi.fn();
    const executorQueue = {
      listPackets: vi.fn().mockReturnValue([createTaskPacket()]),
      saveResult,
    };
    const task = createTaskMarkdown({
      source_repo_path: "/Users/test/dev/repo-name",
      branch: "feature/ambient",
    });
    await taskManager.writeTask(
      join(tempDir, "task-task-1.md"),
      task,
      [
        "## Task Packet",
        "",
        "- packet_id: packet-1",
        "- boundary: work",
        "- execution_target: remote",
        "- repo_path: /Users/test/dev/repo-name",
        "- repo_branch: feature/ambient",
      ].join("\n"),
    );
    const artifacts: ExecutionArtifacts = {
      patchRef: "abc123def456",
      verificationResults: [
        { name: "unit-tests", status: "passed", details: "10 tests passed" },
      ],
      followUps: ["Add integration tests"],
      escalationReason: undefined,
    };
    const event: TaskStatusUpdate = {
      type: "task-status-update",
      taskId: "task-1",
      oldState: "running",
      newState: "done",
      timestamp: "2026-01-01T00:10:00.000Z",
    };

    await maybeRecordExecutorResultForTaskEvent({
      event,
      executorQueue: executorQueue as never,
      taskManager: taskManager as never,
      tasksDir: tempDir,
      artifacts,
    });

    expect(saveResult).toHaveBeenCalledWith(
      expect.objectContaining({
        packetId: "packet-1",
        status: "succeeded",
        patchRef: "abc123def456",
        verificationResults: [
          { name: "unit-tests", status: "passed", details: "10 tests passed" },
        ],
        followUps: ["Add integration tests"],
      }),
    );
  });

  it("falls back to stub when artifacts not provided", async () => {
    const saveResult = vi.fn();
    const executorQueue = {
      listPackets: vi.fn().mockReturnValue([createTaskPacket()]),
      saveResult,
    };
    const task = createTaskMarkdown({
      source_repo_path: "/Users/test/dev/repo-name",
    });
    await taskManager.writeTask(
      join(tempDir, "task-task-1.md"),
      task,
      "## Task Packet\n\n- repo_path: /Users/test/dev/repo-name",
    );
    const event: TaskStatusUpdate = {
      type: "task-status-update",
      taskId: "task-1",
      oldState: "running",
      newState: "done",
      timestamp: "2026-01-01T00:10:00.000Z",
    };

    await maybeRecordExecutorResultForTaskEvent({
      event,
      executorQueue: executorQueue as never,
      taskManager: taskManager as never,
      tasksDir: tempDir,
      // no artifacts - should fall back to stubs
    });

    expect(saveResult).toHaveBeenCalledWith(
      expect.objectContaining({
        packetId: "packet-1",
        status: "succeeded",
        verificationResults: [],
        followUps: [],
        patchRef: undefined,
      }),
    );
  });
});
