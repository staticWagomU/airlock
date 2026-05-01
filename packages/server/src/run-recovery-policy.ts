import {
  applyRunTransition,
  type Boundary,
  type Run,
  type RunStore,
} from "@airlock/shared";

export type ThreeStrikePolicyOptions = {
  store: RunStore;
  boundary: Boundary;
  runId: string;
  threshold?: number;
  now?: string;
};

export type ThreeStrikePolicyResult =
  | { blocked: true; run: Run; failureSignature: string; attemptCount: number }
  | {
      blocked: false;
      run: Run;
      failureSignature: string;
      attemptCount: number;
    };

export async function applyThreeStrikeBlockedPolicy(
  options: ThreeStrikePolicyOptions,
): Promise<ThreeStrikePolicyResult> {
  const threshold = options.threshold ?? 3;
  const run = await options.store.get(options.boundary, options.runId);
  if (!run) {
    throw new Error(`run not found: ${options.runId}`);
  }
  const failureSignature = failureSignatureForRun(run);
  const attempts = await options.store.listByTask(options.boundary, run.taskId);
  const attemptCount = attempts.filter(
    (attempt) => failureSignatureForRun(attempt) === failureSignature,
  ).length;

  if (run.state !== "failed" || attemptCount < threshold) {
    return { attemptCount, blocked: false, failureSignature, run };
  }

  const blocked = applyRunTransition(
    {
      ...run,
      lastFailureReason: `Blocked after ${attemptCount} attempts: ${failureSignature}`,
    },
    "blocked",
    { now: options.now },
  );
  await options.store.update(options.boundary, blocked);
  return { attemptCount, blocked: true, failureSignature, run: blocked };
}

export function failureSignatureForRun(
  run: Pick<Run, "lastFailureReason">,
): string {
  return normalizeFailureReason(run.lastFailureReason ?? "unknown failure");
}

function normalizeFailureReason(reason: string): string {
  return reason
    .toLowerCase()
    .replace(/\b[0-9a-f]{7,40}\b/g, "<hash>")
    .replace(/\b\d{4}-\d{2}-\d{2}t\S+\b/g, "<timestamp>")
    .replace(/\b\d+\b/g, "<number>")
    .replace(/\s+/g, " ")
    .trim();
}
