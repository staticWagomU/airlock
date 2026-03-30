import type { TaskMarkdown } from "@symphony/shared";
import type { WorkerRegistry } from "./worker-registry.js";

export interface DispatchTarget {
  type: "local" | "remote";
  workerId?: string; // only for remote
}

/**
 * Resolve where a task should be dispatched.
 *
 * Routing logic (per PLANS.md Phase 3):
 * 1. task.host is empty string or matches localHostname -> { type: "local" }
 * 2. task.host is specified -> find active workers via registry.getWorkersForHost(task.host)
 * 3. Among matching workers, select one that is "active" (skip "draining")
 * 4. If no matching active worker found -> return null (task stays unclaimed, waiting for worker)
 */
export function resolveDispatchTarget(
  task: TaskMarkdown,
  localHostname: string,
  registry: WorkerRegistry | null | undefined,
): DispatchTarget | null {
  // Defensive: if registry is not available, treat as local
  if (!registry) {
    return { type: "local" };
  }

  // Empty host or matching local hostname -> local dispatch
  if (task.host === "" || task.host === localHostname) {
    return { type: "local" };
  }

  // Remote dispatch: find active workers for the specified host
  const workers = registry.getWorkersForHost(task.host);
  const activeWorker = workers.find((w) => w.status === "active");

  if (!activeWorker) {
    // No active worker available for this host; task stays unclaimed
    return null;
  }

  return { type: "remote", workerId: activeWorker.workerId };
}
