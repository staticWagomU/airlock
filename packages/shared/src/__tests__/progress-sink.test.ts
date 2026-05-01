import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type ProgressEvent,
  type ProgressSink,
  progressEventSchema,
} from "../progress-sink.js";

const baseMeta = {
  runId: "run_20260501_120000",
  taskId: "task_20260501_001",
  emittedAt: "2026-05-01T12:00:00.000Z",
};

describe("ProgressEvent schemas", () => {
  describe("runStarted", () => {
    it("accepts a valid runStarted event", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "runStarted",
        executorKind: "ssh-pc",
        branch: "agent/issue-1",
      });
      expect(result.type).toBe("runStarted");
    });

    it("requires executorKind", () => {
      expect(() =>
        progressEventSchema.parse({
          ...baseMeta,
          type: "runStarted",
        }),
      ).toThrow();
    });
  });

  describe("planUpdated", () => {
    it("accepts an array of checklist items", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "planUpdated",
        items: [
          { text: "プロジェクト方針を確認", checked: true },
          { text: "実装", checked: false },
        ],
      });
      if (result.type !== "planUpdated") throw new Error("variant mismatch");
      expect(result.items).toHaveLength(2);
    });

    it("rejects items missing text", () => {
      expect(() =>
        progressEventSchema.parse({
          ...baseMeta,
          type: "planUpdated",
          items: [{ checked: false }],
        }),
      ).toThrow();
    });
  });

  describe("progressAppended", () => {
    it("accepts a single progress entry", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "progressAppended",
        entry: {
          timestamp: "2026-05-01T12:34:00.000Z",
          text: "Google Meet lookup URL を確認",
        },
      });
      if (result.type !== "progressAppended")
        throw new Error("variant mismatch");
      expect(result.entry.text).toContain("Meet");
    });
  });

  describe("validationUpdated", () => {
    it("accepts validation entries with statuses", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "validationUpdated",
        items: [
          { name: "targeted test", status: "passed" },
          { name: "build", status: "pending" },
        ],
      });
      if (result.type !== "validationUpdated")
        throw new Error("variant mismatch");
      expect(result.items[0]?.status).toBe("passed");
    });

    it("rejects unknown validation status", () => {
      expect(() =>
        progressEventSchema.parse({
          ...baseMeta,
          type: "validationUpdated",
          items: [{ name: "x", status: "maybe" }],
        }),
      ).toThrow();
    });
  });

  describe("artifactAdded", () => {
    it("accepts a PR artifact", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "artifactAdded",
        kind: "pr",
        ref: "https://github.com/staticWagomU/meet-jerky/pull/123",
        label: "PR #123",
      });
      if (result.type !== "artifactAdded") throw new Error("variant mismatch");
      expect(result.kind).toBe("pr");
    });

    it("rejects unknown artifact kind", () => {
      expect(() =>
        progressEventSchema.parse({
          ...baseMeta,
          type: "artifactAdded",
          kind: "video",
          ref: "x",
        }),
      ).toThrow();
    });
  });

  describe("blockerSet", () => {
    it("accepts an array of blocker strings", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "blockerSet",
        blockers: ["秘密情報の参照が必要", "外部 API key が未設定"],
      });
      if (result.type !== "blockerSet") throw new Error("variant mismatch");
      expect(result.blockers).toHaveLength(2);
    });

    it("accepts empty blockers (clearing the blocker list)", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "blockerSet",
        blockers: [],
      });
      if (result.type !== "blockerSet") throw new Error("variant mismatch");
      expect(result.blockers).toHaveLength(0);
    });
  });

  describe("runFinished", () => {
    it("accepts done with no reason", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "runFinished",
        finalState: "done",
      });
      if (result.type !== "runFinished") throw new Error("variant mismatch");
      expect(result.finalState).toBe("done");
    });

    it("accepts blocked with reason", () => {
      const result = progressEventSchema.parse({
        ...baseMeta,
        type: "runFinished",
        finalState: "blocked",
        reason: "3 strikes — 同じ失敗が繰り返された",
      });
      if (result.type !== "runFinished") throw new Error("variant mismatch");
      expect(result.reason).toContain("strikes");
    });

    it("rejects non-terminal finalState (e.g. running)", () => {
      expect(() =>
        progressEventSchema.parse({
          ...baseMeta,
          type: "runFinished",
          finalState: "running",
        }),
      ).toThrow();
    });
  });

  describe("variant discrimination", () => {
    it("rejects unknown event type", () => {
      expect(() =>
        progressEventSchema.parse({
          ...baseMeta,
          type: "noteEdited",
        }),
      ).toThrow();
    });

    it("requires runId / taskId / emittedAt on every variant", () => {
      // 意図的に runtime 不正な値を作って schema が拒否することを検証する。
      // 型システム上は ProgressEvent を満たさないため unknown 経由で渡す。
      const variants: unknown[] = [
        { type: "runStarted", executorKind: "ssh-pc" },
        { type: "planUpdated", items: [] },
        {
          type: "progressAppended",
          entry: { timestamp: "2026-05-01T12:00:00Z", text: "x" },
        },
        { type: "validationUpdated", items: [] },
        { type: "artifactAdded", kind: "log", ref: "x" },
        { type: "blockerSet", blockers: [] },
        { type: "runFinished", finalState: "done" },
      ];
      for (const v of variants) {
        expect(() => progressEventSchema.parse(v)).toThrow();
      }
    });
  });
});

describe("ProgressSink interface contract", () => {
  it("a mock implementation satisfies the interface", async () => {
    const seen: ProgressEvent[] = [];
    const mock: ProgressSink = {
      async emit(event: ProgressEvent): Promise<void> {
        seen.push(event);
      },
    };

    await mock.emit({
      ...baseMeta,
      type: "runStarted",
      executorKind: "ssh-pc",
    });

    expect(seen).toHaveLength(1);
    expectTypeOf(mock.emit).toBeFunction();
  });
});
