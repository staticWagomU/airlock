import type { RunAttemptPhase } from "@symphony/shared";

/** SPEC §10.6: turn_timeout_ms exceeded */
export class TurnTimeoutError extends Error {
  override name = "TurnTimeoutError" as const;
  constructor(message = "Turn timeout exceeded") {
    super(message);
  }
}

/** SPEC §8.5: stall_timeout_ms exceeded */
export class StallError extends Error {
  override name = "StallError" as const;
  constructor(message = "Agent stalled — no activity within stall timeout") {
    super(message);
  }
}

/** SPEC §7.2: canceled by reconciliation */
export class ReconciliationCancelError extends Error {
  override name = "ReconciliationCancelError" as const;
  constructor(message = "Canceled by reconciliation") {
    super(message);
  }
}

/** SPEC §10.6: read_timeout_ms during session init */
export class ReadTimeoutError extends Error {
  override name = "ReadTimeoutError" as const;
  constructor(message = "Read timeout during session initialization") {
    super(message);
  }
}

/** SPEC §10.5: agent requested user input → hard failure */
export class UserInputRequiredError extends Error {
  override name = "UserInputRequiredError" as const;
  constructor(
    message = "Agent requested user input — not allowed in autonomous mode",
  ) {
    super(message);
  }
}

/**
 * Map an error to its corresponding RunAttempt terminal phase.
 * SPEC §7.2: Each phase transitions the RunAttempt explicitly.
 *
 * @param error - The error to map
 * @returns The RunAttemptPhase corresponding to this error type
 */
export function mapErrorToPhase(error: unknown): RunAttemptPhase {
  if (error instanceof TurnTimeoutError) return "timed_out";
  if (error instanceof StallError) return "stalled";
  if (error instanceof ReconciliationCancelError)
    return "canceled_by_reconciliation";
  return "failed";
}
