import type { Boundary, ProgressEventStore, RunStore } from "@airlock/shared";
import type { ObsidianProgressSink } from "./obsidian/obsidian-progress-sink.js";

export type ProgressProjectionRebuildOptions = {
  boundary: Boundary;
  runStore: RunStore;
  eventStore: ProgressEventStore;
  obsidianSink: ObsidianProgressSink;
};

export async function rebuildActiveRunProjections(
  options: ProgressProjectionRebuildOptions,
): Promise<number> {
  const runs = await options.runStore.listActive(options.boundary);
  let rebuilt = 0;
  for (const run of runs) {
    const events = await options.eventStore.listByRun(
      options.boundary,
      run.runId,
    );
    if (events.length === 0) continue;
    await options.obsidianSink.rebuildRun(events);
    rebuilt += 1;
  }
  return rebuilt;
}
