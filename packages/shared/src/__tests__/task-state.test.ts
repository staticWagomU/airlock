import { describe, expect, it } from "vitest";
import {
  isTerminalState,
  isValidTransition,
  TASK_STATES,
  TERMINAL_STATES,
  taskStateSchema,
} from "../task-state.js";

describe("TaskState", () => {
  describe("TASK_STATES", () => {
    it("should contain all 9 states", () => {
      expect(TASK_STATES).toHaveLength(9);
    });

    it("should include expected states", () => {
      expect(TASK_STATES).toContain("pending_triage");
      expect(TASK_STATES).toContain("awaiting_decision");
      expect(TASK_STATES).toContain("unclaimed");
      expect(TASK_STATES).toContain("claimed");
      expect(TASK_STATES).toContain("running");
      expect(TASK_STATES).toContain("retry_queued");
      expect(TASK_STATES).toContain("review");
      expect(TASK_STATES).toContain("done");
      expect(TASK_STATES).toContain("cancelled");
    });
  });

  describe("taskStateSchema", () => {
    it("should accept valid states", () => {
      for (const state of TASK_STATES) {
        expect(taskStateSchema.parse(state)).toBe(state);
      }
    });

    it("should reject invalid states", () => {
      expect(() => taskStateSchema.parse("invalid")).toThrow();
      expect(() => taskStateSchema.parse("")).toThrow();
      expect(() => taskStateSchema.parse(123)).toThrow();
    });
  });

  describe("isValidTransition", () => {
    it("should allow pending_triage -> awaiting_decision", () => {
      expect(isValidTransition("pending_triage", "awaiting_decision")).toBe(
        true,
      );
    });

    it("should allow awaiting_decision -> unclaimed", () => {
      expect(isValidTransition("awaiting_decision", "unclaimed")).toBe(true);
    });

    it("should allow awaiting_decision -> cancelled", () => {
      expect(isValidTransition("awaiting_decision", "cancelled")).toBe(true);
    });

    it("should allow unclaimed -> claimed", () => {
      expect(isValidTransition("unclaimed", "claimed")).toBe(true);
    });

    it("should allow claimed -> running", () => {
      expect(isValidTransition("claimed", "running")).toBe(true);
    });

    it("should allow running -> review", () => {
      expect(isValidTransition("running", "review")).toBe(true);
    });

    it("should allow running -> retry_queued", () => {
      expect(isValidTransition("running", "retry_queued")).toBe(true);
    });

    it("should allow running -> done", () => {
      expect(isValidTransition("running", "done")).toBe(true);
    });

    it("should allow running -> cancelled", () => {
      expect(isValidTransition("running", "cancelled")).toBe(true);
    });

    it("should allow retry_queued -> claimed (retry)", () => {
      expect(isValidTransition("retry_queued", "claimed")).toBe(true);
    });

    it("should allow retry_queued -> cancelled", () => {
      expect(isValidTransition("retry_queued", "cancelled")).toBe(true);
    });

    it("should allow review -> done", () => {
      expect(isValidTransition("review", "done")).toBe(true);
    });

    it("should allow review -> running (rework)", () => {
      expect(isValidTransition("review", "running")).toBe(true);
    });

    it("should reject invalid transitions from terminal states", () => {
      expect(isValidTransition("done", "running")).toBe(false);
      expect(isValidTransition("done", "pending_triage")).toBe(false);
      expect(isValidTransition("cancelled", "running")).toBe(false);
      expect(isValidTransition("cancelled", "pending_triage")).toBe(false);
    });

    it("should reject skipping states", () => {
      expect(isValidTransition("pending_triage", "running")).toBe(false);
      expect(isValidTransition("unclaimed", "running")).toBe(false);
      expect(isValidTransition("claimed", "done")).toBe(false);
    });

    it("should reject backward transitions not explicitly allowed", () => {
      expect(isValidTransition("running", "claimed")).toBe(false);
      expect(isValidTransition("review", "claimed")).toBe(false);
    });

    it("should allow unclaimed -> pending_triage (reassign)", () => {
      expect(isValidTransition("unclaimed", "pending_triage")).toBe(true);
    });
  });

  describe("isTerminalState", () => {
    it("should return true for done", () => {
      expect(isTerminalState("done")).toBe(true);
    });

    it("should return true for cancelled", () => {
      expect(isTerminalState("cancelled")).toBe(true);
    });

    it("should return false for non-terminal states", () => {
      const nonTerminal = TASK_STATES.filter(
        (s) => !TERMINAL_STATES.includes(s),
      );
      for (const state of nonTerminal) {
        expect(isTerminalState(state)).toBe(false);
      }
    });
  });
});
