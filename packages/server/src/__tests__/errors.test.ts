import { describe, expect, it } from "vitest";
import {
  ReadTimeoutError,
  ReconciliationCancelError,
  StallError,
  TurnTimeoutError,
  UserInputRequiredError,
  mapErrorToPhase,
} from "../errors.js";
import { PermissionViolationError } from "../permission-guard.js";

describe("Custom error classes", () => {
  describe("TurnTimeoutError", () => {
    it("should have correct name", () => {
      const err = new TurnTimeoutError();
      expect(err.name).toBe("TurnTimeoutError");
    });

    it("should have default message", () => {
      const err = new TurnTimeoutError();
      expect(err.message).toBe("Turn timeout exceeded");
    });

    it("should accept custom message", () => {
      const err = new TurnTimeoutError("custom timeout");
      expect(err.message).toBe("custom timeout");
    });

    it("should be instanceof Error", () => {
      expect(new TurnTimeoutError()).toBeInstanceOf(Error);
    });
  });

  describe("StallError", () => {
    it("should have correct name", () => {
      const err = new StallError();
      expect(err.name).toBe("StallError");
    });

    it("should have default message", () => {
      const err = new StallError();
      expect(err.message).toBe(
        "Agent stalled — no activity within stall timeout",
      );
    });

    it("should accept custom message", () => {
      const err = new StallError("custom stall");
      expect(err.message).toBe("custom stall");
    });

    it("should be instanceof Error", () => {
      expect(new StallError()).toBeInstanceOf(Error);
    });
  });

  describe("ReconciliationCancelError", () => {
    it("should have correct name", () => {
      const err = new ReconciliationCancelError();
      expect(err.name).toBe("ReconciliationCancelError");
    });

    it("should have default message", () => {
      const err = new ReconciliationCancelError();
      expect(err.message).toBe("Canceled by reconciliation");
    });

    it("should accept custom message", () => {
      const err = new ReconciliationCancelError("custom cancel");
      expect(err.message).toBe("custom cancel");
    });

    it("should be instanceof Error", () => {
      expect(new ReconciliationCancelError()).toBeInstanceOf(Error);
    });
  });

  describe("ReadTimeoutError", () => {
    it("should have correct name", () => {
      const err = new ReadTimeoutError();
      expect(err.name).toBe("ReadTimeoutError");
    });

    it("should have default message", () => {
      const err = new ReadTimeoutError();
      expect(err.message).toBe("Read timeout during session initialization");
    });

    it("should accept custom message", () => {
      const err = new ReadTimeoutError("custom read timeout");
      expect(err.message).toBe("custom read timeout");
    });

    it("should be instanceof Error", () => {
      expect(new ReadTimeoutError()).toBeInstanceOf(Error);
    });
  });

  describe("UserInputRequiredError", () => {
    it("should have correct name", () => {
      const err = new UserInputRequiredError();
      expect(err.name).toBe("UserInputRequiredError");
    });

    it("should have default message", () => {
      const err = new UserInputRequiredError();
      expect(err.message).toBe(
        "Agent requested user input — not allowed in autonomous mode",
      );
    });

    it("should accept custom message", () => {
      const err = new UserInputRequiredError("custom input error");
      expect(err.message).toBe("custom input error");
    });

    it("should be instanceof Error", () => {
      expect(new UserInputRequiredError()).toBeInstanceOf(Error);
    });
  });

  describe("mapErrorToPhase", () => {
    it("should map TurnTimeoutError to timed_out", () => {
      expect(mapErrorToPhase(new TurnTimeoutError())).toBe("timed_out");
    });

    it("should map StallError to stalled", () => {
      expect(mapErrorToPhase(new StallError())).toBe("stalled");
    });

    it("should map ReconciliationCancelError to canceled_by_reconciliation", () => {
      expect(mapErrorToPhase(new ReconciliationCancelError())).toBe(
        "canceled_by_reconciliation",
      );
    });

    it("should map PermissionViolationError to failed", () => {
      const err = new PermissionViolationError("network", "fetch", "none");
      expect(mapErrorToPhase(err)).toBe("failed");
    });

    it("should map unknown errors to failed", () => {
      expect(mapErrorToPhase(new Error("unexpected"))).toBe("failed");
      expect(mapErrorToPhase("string error")).toBe("failed");
    });
  });
});
