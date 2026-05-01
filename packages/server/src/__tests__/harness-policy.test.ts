import type { AmbientTask } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import {
  applyHarnessDispatchPolicy,
  assertHarnessAutoMergeAllowed,
  evaluateHarnessPolicy,
} from "../harness-policy.js";

function createTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    audit: {
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    },
    boundary: "private",
    dispatch: {
      preferredExecution: "none",
    },
    enrichment: {
      confidence: 0.8,
      nextActions: [],
      relatedLinks: [],
      summary: "Improve Airlock executor policy",
    },
    evidence: [],
    id: "ambient-harness-1",
    kind: "harness",
    memoryRefs: {
      longTerm: [],
      shortTerm: [],
    },
    original: {
      text: "Improve Airlock executor policy",
      title: "Improve Airlock",
    },
    source: {
      capturedAt: "2026-05-01T00:00:00.000Z",
      kind: "manual",
      sourceId: "manual:harness",
    },
    state: {
      approvalStatus: "auto",
      kind: "enriched",
    },
    ...overrides,
  };
}

describe("harness-policy", () => {
  it("requires review before terminal success and forbids auto-merge", () => {
    const decision = evaluateHarnessPolicy(createTask());

    expect(decision).toMatchObject({
      applies: true,
      autoMergeAllowed: false,
      requiresReviewBeforeTerminal: true,
    });
    expect(() => assertHarnessAutoMergeAllowed(createTask())).toThrow(
      "must not auto-merge",
    );
  });

  it("requires additional confirmation for destructive or self-modifying changes", () => {
    const decision = evaluateHarnessPolicy(
      createTask({
        original: {
          text: "Update Airlock startup and delete obsolete systemd unit",
          title: "Runtime change",
        },
      }),
    );

    expect(decision).toMatchObject({
      applyRuntimeChangesAfterRestart: true,
      requiresAdditionalConfirmation: true,
    });
    expect(decision.reasons).toContain(
      "Runtime-affecting Airlock change applies after next startup",
    );
  });

  it("marks dispatched harness tasks as needs_review", () => {
    const task = applyHarnessDispatchPolicy(
      createTask({
        state: {
          approvalStatus: "auto",
          kind: "dispatched",
        },
      }),
    );

    expect(task.state).toEqual({
      approvalStatus: "needs_review",
      kind: "dispatched",
    });
  });

  it("does not apply to coding tasks", () => {
    const decision = evaluateHarnessPolicy(
      createTask({
        kind: "coding",
      }),
    );

    expect(decision).toEqual({
      applies: false,
      applyRuntimeChangesAfterRestart: false,
      autoMergeAllowed: true,
      reasons: [],
      requiresAdditionalConfirmation: false,
      requiresReviewBeforeTerminal: false,
    });
  });
});
