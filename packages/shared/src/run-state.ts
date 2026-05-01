import { z } from "zod";

// 設計 §8.1 の 11 状態。1 回の Executor 実行試行を表す。
// 注意: AmbientTask の lifecycle を表す TaskState (task-state.ts, 9 状態) とは別物。
// 命名 (RUN_STATES vs TASK_STATES) で混同を防ぐ。
export const RUN_STATES = [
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

export type RunState = (typeof RUN_STATES)[number];

export const runStateSchema = z.enum(RUN_STATES);

const VALID_TRANSITIONS: Record<RunState, RunState[]> = {
  queued: ["preparing", "cancelled"],
  preparing: ["running", "failed", "cancelled"],
  running: ["idle", "stalled", "needs_review", "failed", "done", "cancelled"],
  idle: ["running", "stalled", "cancelled"],
  stalled: ["recovering", "failed", "cancelled"],
  recovering: ["running", "failed", "cancelled"],
  needs_review: ["done", "running", "cancelled"],
  // blocked は 3-strike や安全停止後の状態。自走復帰はせず、
  // 人間操作 (cancel) のみが残された退路。
  blocked: ["cancelled"],
  failed: ["recovering", "blocked", "cancelled"],
  done: [],
  cancelled: [],
};

// 「terminal = 自走で先に進めない」の意味。done / cancelled は完全 dead-end、
// blocked は cancel のみ受理する半 terminal。
export const TERMINAL_RUN_STATES: readonly RunState[] = [
  "done",
  "cancelled",
  "blocked",
];

export function isValidRunTransition(from: RunState, to: RunState): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export function isTerminalRunState(state: RunState): boolean {
  return (TERMINAL_RUN_STATES as readonly string[]).includes(state);
}
