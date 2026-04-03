import type { TaskMarkdown } from "@symphony/shared";
import type { WorkerRegistry } from "./worker-registry.js";
import type { WorkerInfo } from "@symphony/shared";

export interface DispatchTarget {
  type: "local" | "remote";
  workerId?: string; // only for remote
}

function normalizeCapability(value: string): string {
  if (value === "claude") return "claude-code";
  return value;
}

function getCapabilityValue(worker: WorkerInfo, prefix: string): string | null {
  const capability = worker.capabilities
    .map(normalizeCapability)
    .find((entry) => entry.startsWith(`${prefix}:`));
  return capability ? capability.slice(prefix.length + 1) : null;
}

function satisfiesRankedCapability(
  actual: string | null,
  required: string | undefined,
  order: readonly string[],
): boolean {
  if (!required) return true;
  if (!actual) return false;
  const actualIndex = order.indexOf(actual);
  const requiredIndex = order.indexOf(required);
  return actualIndex >= requiredIndex && requiredIndex !== -1;
}

function workerSupportsTask(worker: WorkerInfo, task: TaskMarkdown): boolean {
  const capabilities = new Set(worker.capabilities.map(normalizeCapability));

  if (task.required_tools && task.required_tools.length > 0) {
    for (const tool of task.required_tools.map(normalizeCapability)) {
      if (!capabilities.has(tool)) {
        return false;
      }
    }
  }

  if (!task.agent || task.agent.trim() === "") {
    return (
      satisfiesRankedCapability(
        getCapabilityValue(worker, "network"),
        task.required_network,
        ["none", "limited", "normal"],
      ) &&
      satisfiesRankedCapability(
        getCapabilityValue(worker, "git"),
        task.required_git,
        ["read_only", "branch_write"],
      ) &&
      satisfiesRankedCapability(
        getCapabilityValue(worker, "filesystem"),
        task.required_filesystem,
        ["read_only", "workspace_write"],
      )
    );
  }

  const required = normalizeCapability(task.agent.trim());
  return (
    capabilities.has(required) &&
    satisfiesRankedCapability(
      getCapabilityValue(worker, "network"),
      task.required_network,
      ["none", "limited", "normal"],
    ) &&
    satisfiesRankedCapability(
      getCapabilityValue(worker, "git"),
      task.required_git,
      ["read_only", "branch_write"],
    ) &&
    satisfiesRankedCapability(
      getCapabilityValue(worker, "filesystem"),
      task.required_filesystem,
      ["read_only", "workspace_write"],
    )
  );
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

  // Synthetic remote host used by task-packet dispatch:
  // send to any active worker when a specific hostname is not required.
  if (task.host === "remote") {
    const activeWorker = registry.getActiveWorkers().find(
      (worker) =>
        worker.status === "active" && workerSupportsTask(worker, task),
    );
    return activeWorker
      ? { type: "remote", workerId: activeWorker.workerId }
      : null;
  }

  // Remote dispatch: find active workers for the specified host
  const workers = registry.getWorkersForHost(task.host);
  const activeWorker = workers.find(
    (w) => w.status === "active" && workerSupportsTask(w, task),
  );

  if (!activeWorker) {
    // No active worker available for this host; task stays unclaimed
    return null;
  }

  return { type: "remote", workerId: activeWorker.workerId };
}
