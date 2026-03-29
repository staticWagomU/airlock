import { describe, expect, it } from "vitest";
import {
  RUN_ATTEMPT_PHASES,
  TERMINAL_PHASES,
  isTerminalPhase,
  runAttemptPhaseSchema,
  runAttemptSchema,
} from "../run-attempt.js";

describe("RunAttempt schemas", () => {
  describe("runAttemptPhaseSchema", () => {
    it("should accept all 11 phases", () => {
      const phases = [
        "preparing_workspace",
        "building_prompt",
        "launching_agent_process",
        "initializing_session",
        "streaming_turn",
        "finishing",
        "succeeded",
        "failed",
        "timed_out",
        "stalled",
        "canceled_by_reconciliation",
      ];
      for (const phase of phases) {
        expect(runAttemptPhaseSchema.parse(phase)).toBe(phase);
      }
    });

    it("should reject invalid phase", () => {
      expect(() => runAttemptPhaseSchema.parse("invalid_phase")).toThrow();
    });
  });

  describe("RUN_ATTEMPT_PHASES", () => {
    it("should contain exactly 11 phases", () => {
      expect(RUN_ATTEMPT_PHASES).toHaveLength(11);
    });
  });

  describe("TERMINAL_PHASES", () => {
    it("should contain exactly 5 terminal phases", () => {
      expect(TERMINAL_PHASES).toHaveLength(5);
    });

    it("should be a subset of RUN_ATTEMPT_PHASES", () => {
      for (const phase of TERMINAL_PHASES) {
        expect(RUN_ATTEMPT_PHASES).toContain(phase);
      }
    });
  });

  describe("isTerminalPhase", () => {
    it("should return true for succeeded", () => {
      expect(isTerminalPhase("succeeded")).toBe(true);
    });

    it("should return true for failed", () => {
      expect(isTerminalPhase("failed")).toBe(true);
    });

    it("should return true for timed_out", () => {
      expect(isTerminalPhase("timed_out")).toBe(true);
    });

    it("should return true for stalled", () => {
      expect(isTerminalPhase("stalled")).toBe(true);
    });

    it("should return true for canceled_by_reconciliation", () => {
      expect(isTerminalPhase("canceled_by_reconciliation")).toBe(true);
    });

    it("should return false for streaming_turn", () => {
      expect(isTerminalPhase("streaming_turn")).toBe(false);
    });

    it("should return false for preparing_workspace", () => {
      expect(isTerminalPhase("preparing_workspace")).toBe(false);
    });

    it("should return false for all non-terminal phases", () => {
      const nonTerminal = RUN_ATTEMPT_PHASES.filter(
        (p) => !(TERMINAL_PHASES as readonly string[]).includes(p),
      );
      for (const phase of nonTerminal) {
        expect(isTerminalPhase(phase)).toBe(false);
      }
    });
  });

  describe("runAttemptSchema", () => {
    const validAttempt = {
      taskId: "task-001",
      taskIdentifier: "fix-bug-123",
      attempt: 1,
      workspacePath: "/workspaces/my-app",
      startedAt: "2026-03-29T00:00:00Z",
      phase: "streaming_turn" as const,
    };

    it("should validate a complete run attempt", () => {
      expect(runAttemptSchema.parse(validAttempt)).toEqual(validAttempt);
    });

    it("should allow null attempt (first run)", () => {
      const withNullAttempt = { ...validAttempt, attempt: null };
      expect(runAttemptSchema.parse(withNullAttempt)).toEqual(withNullAttempt);
    });

    it("should allow optional error field", () => {
      const withError = { ...validAttempt, error: "Something went wrong" };
      expect(runAttemptSchema.parse(withError)).toEqual(withError);
    });

    it("should validate without error field", () => {
      const result = runAttemptSchema.parse(validAttempt);
      expect(result.error).toBeUndefined();
    });

    it("should reject missing required fields", () => {
      expect(() => runAttemptSchema.parse({})).toThrow();
      expect(() =>
        runAttemptSchema.parse({ taskId: "task-001" }),
      ).toThrow();
    });

    it("should reject negative attempt", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, attempt: -1 }),
      ).toThrow();
    });

    it("should reject non-integer attempt", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, attempt: 1.5 }),
      ).toThrow();
    });

    it("should accept zero attempt", () => {
      const withZero = { ...validAttempt, attempt: 0 };
      expect(runAttemptSchema.parse(withZero)).toEqual(withZero);
    });

    it("should reject empty taskId", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, taskId: "" }),
      ).toThrow();
    });

    it("should reject empty taskIdentifier", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, taskIdentifier: "" }),
      ).toThrow();
    });

    it("should reject empty workspacePath", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, workspacePath: "" }),
      ).toThrow();
    });

    it("should reject invalid startedAt datetime", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, startedAt: "not-a-date" }),
      ).toThrow();
    });

    it("should reject invalid phase", () => {
      expect(() =>
        runAttemptSchema.parse({ ...validAttempt, phase: "invalid_phase" }),
      ).toThrow();
    });
  });
});
