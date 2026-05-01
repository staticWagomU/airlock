import { z } from "zod";
import {
  isValidRunTransition,
  type RunState,
  runStateSchema,
} from "./run-state.js";

// 1 回の Executor 実行試行 (run) の値型。
// AmbientTask 1 件に対して 0..N 個の Run が紐づく (resume / retry のたびに新規)。
//
// executorKind は 1.4 で executorKindSchema が追加されたら enum に置き換える予定。
// それまでは Step 3 以降で型を tighten すれば足りるため opaque string。
export const runSchema = z.object({
  runId: z.string().min(1),
  taskId: z.string().min(1),
  state: runStateSchema,
  startedAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  lastHeartbeatAt: z.string().datetime().optional(),
  executorKind: z.string().min(1).optional(),
  executorRunHandle: z.string().min(1).optional(),
  branch: z.string().min(1).optional(),
  lastFailureReason: z.string().min(1).optional(),
});

export type Run = z.infer<typeof runSchema>;

export type ApplyRunTransitionOptions = {
  // 注入可能なクロック。テスト容易性のため。省略時は `Date.now()`。
  now?: string;
};

export function applyRunTransition(
  run: Run,
  next: RunState,
  options: ApplyRunTransitionOptions = {},
): Run {
  if (!isValidRunTransition(run.state, next)) {
    throw new Error(
      `invalid run transition: ${run.state} → ${next} (run=${run.runId})`,
    );
  }

  const updatedAt = options.now ?? new Date().toISOString();
  return { ...run, state: next, updatedAt };
}
