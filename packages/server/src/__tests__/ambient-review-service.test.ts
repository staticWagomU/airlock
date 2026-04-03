import type { AmbientTask } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAmbientStore } from "../ambient-store.js";
import {
  approveAmbientTask,
  holdAmbientTask,
  rejectAmbientTask,
} from "../ambient-review-service.js";

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    boundary: "ambiguous",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-04-03T00:00:00Z",
    },
    original: {
      text: "Review boundary",
    },
    state: {
      kind: "awaiting_review",
      approvalStatus: "needs_review",
    },
    enrichment: {
      nextActions: [],
      relatedLinks: [],
      confidence: 0.5,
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

describe("ambient-review-service", () => {
  it("approves ambiguous task into a concrete boundary", () => {
    const store = new InMemoryAmbientStore();
    store.saveTask(createAmbientTask());

    const updated = approveAmbientTask({
      store,
      taskId: "ambient-1",
      boundary: "work",
    });

    expect(updated?.boundary).toBe("work");
    expect(updated?.state.approvalStatus).toBe("auto");
  });

  it("holds an ambient task for review", () => {
    const store = new InMemoryAmbientStore();
    store.saveTask(createAmbientTask({ boundary: "work" }));

    const updated = holdAmbientTask({
      store,
      taskId: "ambient-1",
    });

    expect(updated?.state.kind).toBe("awaiting_review");
    expect(updated?.state.approvalStatus).toBe("needs_review");
  });

  it("rejects an ambient task", () => {
    const store = new InMemoryAmbientStore();
    store.saveTask(createAmbientTask({ boundary: "work" }));

    const updated = rejectAmbientTask({
      store,
      taskId: "ambient-1",
    });

    expect(updated?.state.kind).toBe("cancelled");
    expect(updated?.state.approvalStatus).toBe("forbidden");
  });
});
