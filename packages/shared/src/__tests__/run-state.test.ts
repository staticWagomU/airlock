import { describe, expect, it } from "vitest";
import {
  isTerminalRunState,
  isValidRunTransition,
  RUN_STATES,
  runStateSchema,
  TERMINAL_RUN_STATES,
} from "../run-state.js";

describe("RunState", () => {
  describe("RUN_STATES", () => {
    it("should contain all 11 run states from design §8.1", () => {
      expect(RUN_STATES).toHaveLength(11);
    });

    it("should include each expected state name", () => {
      const expected = [
        "queued",
        "preparing",
        "running",
        "idle",
        "stalled",
        "recovering",
        "needs_review",
        "blocked",
        "failed",
        "done",
        "cancelled",
      ] as const;
      for (const name of expected) {
        expect(RUN_STATES).toContain(name);
      }
    });
  });

  describe("runStateSchema", () => {
    it("accepts every defined RUN_STATES value", () => {
      for (const state of RUN_STATES) {
        expect(runStateSchema.parse(state)).toBe(state);
      }
    });

    it("rejects unknown values", () => {
      expect(() => runStateSchema.parse("invalid")).toThrow();
      expect(() => runStateSchema.parse("")).toThrow();
      expect(() => runStateSchema.parse(123)).toThrow();
    });

    it("does not accept TaskState-only names that look similar", () => {
      // TASK_STATES has "review" and "claimed"; RUN_STATES uses "needs_review" instead.
      expect(() => runStateSchema.parse("review")).toThrow();
      expect(() => runStateSchema.parse("claimed")).toThrow();
    });
  });

  describe("isValidRunTransition — happy paths from design §8", () => {
    it("queued → preparing", () => {
      expect(isValidRunTransition("queued", "preparing")).toBe(true);
    });

    it("preparing → running", () => {
      expect(isValidRunTransition("preparing", "running")).toBe(true);
    });

    it("running → idle", () => {
      expect(isValidRunTransition("running", "idle")).toBe(true);
    });

    it("idle → running", () => {
      expect(isValidRunTransition("idle", "running")).toBe(true);
    });

    it("running → stalled", () => {
      expect(isValidRunTransition("running", "stalled")).toBe(true);
    });

    it("stalled → recovering", () => {
      expect(isValidRunTransition("stalled", "recovering")).toBe(true);
    });

    it("recovering → running", () => {
      expect(isValidRunTransition("recovering", "running")).toBe(true);
    });

    it("running → needs_review", () => {
      expect(isValidRunTransition("running", "needs_review")).toBe(true);
    });

    it("needs_review → done", () => {
      expect(isValidRunTransition("needs_review", "done")).toBe(true);
    });

    it("running → failed", () => {
      expect(isValidRunTransition("running", "failed")).toBe(true);
    });

    it("failed → blocked (3-strike rule)", () => {
      expect(isValidRunTransition("failed", "blocked")).toBe(true);
    });

    it("blocked → cancelled (manual abort)", () => {
      expect(isValidRunTransition("blocked", "cancelled")).toBe(true);
    });
  });

  describe("isValidRunTransition — invalid paths", () => {
    it("rejects done → running (terminal success)", () => {
      expect(isValidRunTransition("done", "running")).toBe(false);
    });

    it("rejects cancelled → running (terminal abort)", () => {
      expect(isValidRunTransition("cancelled", "running")).toBe(false);
    });

    it("rejects done → anything", () => {
      for (const next of RUN_STATES) {
        expect(isValidRunTransition("done", next)).toBe(false);
      }
    });

    it("rejects cancelled → anything", () => {
      for (const next of RUN_STATES) {
        expect(isValidRunTransition("cancelled", next)).toBe(false);
      }
    });

    it("rejects skipping queued straight to running", () => {
      expect(isValidRunTransition("queued", "running")).toBe(false);
    });

    it("rejects running → recovering (must pass through stalled or failed)", () => {
      expect(isValidRunTransition("running", "recovering")).toBe(false);
    });
  });

  describe("isTerminalRunState", () => {
    it("returns true for done / cancelled / blocked", () => {
      expect(isTerminalRunState("done")).toBe(true);
      expect(isTerminalRunState("cancelled")).toBe(true);
      expect(isTerminalRunState("blocked")).toBe(true);
    });

    it("returns false for every non-terminal state", () => {
      const nonTerminal = RUN_STATES.filter(
        (state) => !TERMINAL_RUN_STATES.includes(state),
      );
      for (const state of nonTerminal) {
        expect(isTerminalRunState(state)).toBe(false);
      }
    });

    it("TERMINAL_RUN_STATES contains exactly 3 states", () => {
      expect(TERMINAL_RUN_STATES).toHaveLength(3);
    });
  });
});
