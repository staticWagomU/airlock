import type { AmbientTask } from "@airlock/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchAmbientTask } from "../ambient-dispatch-service.js";
import { InMemoryAmbientStore } from "../ambient-store.js";

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    kind: "coding",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-04-03T00:00:00Z",
    },
    original: {
      text: "Implement feature and tests",
      title: "Implement feature",
    },
    state: {
      kind: "enriched",
      approvalStatus: "auto",
    },
    enrichment: {
      summary: "Implement feature and tests",
      nextActions: ["implement", "test", "verify"],
      relatedLinks: [],
      confidence: 0.8,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    dispatch: {
      preferredExecution: "none",
    },
    audit: {
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
    },
    ...overrides,
  };
}

describe("ambient-dispatch-service", () => {
  const store = new InMemoryAmbientStore();
  const executorQueue = {
    enqueue: vi.fn(),
    listPackets: vi.fn().mockReturnValue([]),
    saveResult: vi.fn(),
    listResults: vi.fn().mockReturnValue([]),
  };
  const taskManager = {
    createTaskFromTaskPacket: vi.fn().mockResolvedValue({ id: "task-md-1" }),
  };
  const orchestrator = {
    refresh: vi.fn().mockResolvedValue(undefined),
    recordAudit: vi.fn(),
  };

  beforeEach(() => {
    executorQueue.enqueue.mockClear();
    taskManager.createTaskFromTaskPacket.mockClear();
    orchestrator.refresh.mockClear();
    orchestrator.recordAudit.mockClear();
    store.saveTask(createAmbientTask());
  });

  it("dispatches an ambient task and syncs dispatch state", async () => {
    const result = await dispatchAmbientTask({
      store,
      executorQueue: executorQueue as never,
      taskManager: taskManager as never,
      orchestrator: orchestrator as never,
      tasksDir: "/tmp/tasks",
      taskId: "ambient-1",
      request: {
        repoPath: "/tmp/repo",
      },
    });

    expect(result?.packet.repo.path).toBe("/tmp/repo");
    expect(result?.ambientTask.state.kind).toBe("dispatched");
    expect(result?.ambientTask.dispatch.preferredExecution).toBeDefined();
    expect(executorQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(orchestrator.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps harness dispatch in needs_review and does not add auto-merge", async () => {
    store.saveTask(
      createAmbientTask({
        id: "ambient-harness",
        kind: "harness",
        original: {
          text: "Improve Airlock executor policy",
          title: "Improve Airlock",
        },
      }),
    );

    const result = await dispatchAmbientTask({
      store,
      executorQueue: executorQueue as never,
      taskManager: taskManager as never,
      orchestrator: orchestrator as never,
      tasksDir: "/tmp/tasks",
      taskId: "ambient-harness",
      request: {
        repoPath: "/tmp/repo",
      },
    });

    expect(result?.ambientTask.state).toEqual({
      approvalStatus: "needs_review",
      kind: "dispatched",
    });
    expect(result).not.toBeNull();
    expect(Object.hasOwn(result?.packet ?? {}, "autoMerge")).toBe(false);
    expect(orchestrator.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "dispatch",
        boundary: "work",
        details: expect.objectContaining({
          autoMergeAllowed: false,
          harness: true,
          reviewerRequirement: "needs_review_before_terminal",
        }),
        taskId: "ambient-harness",
      }),
    );
  });
});
