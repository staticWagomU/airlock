import { z } from "zod";

export const RUN_ATTEMPT_PHASES = [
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
] as const;

export const runAttemptPhaseSchema = z.enum(RUN_ATTEMPT_PHASES);
export type RunAttemptPhase = z.infer<typeof runAttemptPhaseSchema>;

export const TERMINAL_PHASES: readonly RunAttemptPhase[] = [
  "succeeded",
  "failed",
  "timed_out",
  "stalled",
  "canceled_by_reconciliation",
];

export function isTerminalPhase(phase: RunAttemptPhase): boolean {
  return (TERMINAL_PHASES as readonly string[]).includes(phase);
}

export const runAttemptSchema = z.object({
  taskId: z.string().min(1),
  taskIdentifier: z.string().min(1),
  attempt: z.number().int().nonnegative().nullable(),
  workspacePath: z.string().min(1),
  startedAt: z.string().datetime(),
  phase: runAttemptPhaseSchema,
  error: z.string().optional(),
});

export type RunAttempt = z.infer<typeof runAttemptSchema>;
