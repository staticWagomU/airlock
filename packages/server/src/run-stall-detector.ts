import {
  applyRunTransition,
  type Boundary,
  type Run,
  type RunStore,
} from "@airlock/shared";

export type RunActivitySnapshot = {
  heartbeatAt?: string;
  logCursorUpdatedAt?: string;
  codexEventAt?: string;
  workspaceLockAt?: string;
};

export type RunStallDetectionOptions = {
  store: RunStore;
  boundaries: Boundary[];
  stallTimeoutMs: number;
  now?: string;
  getActivity?: (boundary: Boundary, run: Run) => RunActivitySnapshot;
};

export type RunStallDetectionResult = {
  stalledRuns: Run[];
};

export async function detectAndMarkStalledRuns(
  options: RunStallDetectionOptions,
): Promise<RunStallDetectionResult> {
  if (options.stallTimeoutMs <= 0) {
    return { stalledRuns: [] };
  }

  const now = options.now ?? new Date().toISOString();
  const nowMs = Date.parse(now);
  const stalledRuns: Run[] = [];

  for (const boundary of options.boundaries) {
    const activeRuns = await options.store.listActive(boundary);
    for (const run of activeRuns) {
      if (!isStallEligible(run)) continue;
      const activity = options.getActivity?.(boundary, run) ?? {};
      const lastActivityMs = latestActivityMs(run, activity);
      if (nowMs - lastActivityMs <= options.stallTimeoutMs) continue;

      const stalled = applyRunTransition(
        {
          ...run,
          lastFailureReason:
            "Run stalled: no heartbeat/log/codex/workspace activity",
        },
        "stalled",
        { now },
      );
      await options.store.update(boundary, stalled);
      stalledRuns.push(stalled);
    }
  }

  return { stalledRuns };
}

function isStallEligible(run: Run): boolean {
  return run.state === "running" || run.state === "idle";
}

function latestActivityMs(run: Run, activity: RunActivitySnapshot): number {
  const timestamps = [
    activity.heartbeatAt ?? run.lastHeartbeatAt,
    activity.logCursorUpdatedAt,
    activity.codexEventAt,
    activity.workspaceLockAt,
    run.updatedAt,
    run.startedAt,
  ];
  return Math.max(
    ...timestamps
      .map((timestamp) => (timestamp ? Date.parse(timestamp) : Number.NaN))
      .filter((value) => Number.isFinite(value)),
  );
}
