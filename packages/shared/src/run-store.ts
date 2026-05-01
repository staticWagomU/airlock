import type { Boundary } from "./boundary.js";
import type { Run } from "./run.js";

export interface RunStore {
  create(boundary: Boundary, run: Run): Promise<void> | void;
  update(boundary: Boundary, run: Run): Promise<void> | void;
  get(
    boundary: Boundary,
    runId: string,
  ): Promise<Run | undefined> | Run | undefined;
  listByTask(boundary: Boundary, taskId: string): Promise<Run[]> | Run[];
  listActive(boundary: Boundary): Promise<Run[]> | Run[];
  updateHeartbeat(
    boundary: Boundary,
    runId: string,
    lastHeartbeatAt: string,
  ): Promise<void> | void;
  updateExecutorRunHandle(
    boundary: Boundary,
    runId: string,
    executorRunHandle: string,
  ): Promise<void> | void;
  updateFailureReason(
    boundary: Boundary,
    runId: string,
    lastFailureReason: string,
  ): Promise<void> | void;
}
