import { z } from "zod";

export const TASK_STATES = [
  "pending_triage",
  "awaiting_decision",
  "unclaimed",
  "claimed",
  "running",
  "retry_queued",
  "review",
  "done",
  "cancelled",
] as const;

export type TaskState = (typeof TASK_STATES)[number];

export const taskStateSchema = z.enum(TASK_STATES);

const VALID_TRANSITIONS: Record<TaskState, TaskState[]> = {
  pending_triage: ["awaiting_decision"],
  awaiting_decision: ["unclaimed", "cancelled"],
  unclaimed: ["claimed", "pending_triage"],
  claimed: ["running"],
  running: ["review", "retry_queued", "done", "cancelled"],
  retry_queued: ["claimed", "cancelled"],
  review: ["done", "running"],
  done: [],
  cancelled: [],
};

export const TERMINAL_STATES: TaskState[] = ["done", "cancelled"];

export function isValidTransition(from: TaskState, to: TaskState): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export function isTerminalState(state: TaskState): boolean {
  return TERMINAL_STATES.includes(state);
}

export const TASK_MODES = ["ai", "human"] as const;
export const taskModeSchema = z.enum(TASK_MODES);
export type TaskMode = z.infer<typeof taskModeSchema>;
