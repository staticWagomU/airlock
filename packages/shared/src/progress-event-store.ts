import type { Boundary } from "./boundary.js";
import type { ProgressEvent } from "./progress-sink.js";

export interface ProgressEventStore {
  append(boundary: Boundary, event: ProgressEvent): Promise<void> | void;
  listByRun(
    boundary: Boundary,
    runId: string,
  ): Promise<ProgressEvent[]> | ProgressEvent[];
  listByTask(
    boundary: Boundary,
    taskId: string,
  ): Promise<ProgressEvent[]> | ProgressEvent[];
  listSince(
    boundary: Boundary,
    emittedAt: string,
  ): Promise<ProgressEvent[]> | ProgressEvent[];
}
