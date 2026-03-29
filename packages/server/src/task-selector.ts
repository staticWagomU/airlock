import {
  type TaskMarkdown,
  type TaskState,
  isTerminalState,
} from "@symphony/shared";

/**
 * Sort candidates per SPEC §8.2:
 * 1. priority ascending (null sorts last)
 * 2. created_at oldest first
 * 3. identifier (id) lexicographic tie-breaker
 */
export function sortForDispatch(candidates: TaskMarkdown[]): TaskMarkdown[] {
  return [...candidates].sort((a, b) => {
    // Priority ascending, null sorts last
    const pa = a.priority ?? Number.MAX_SAFE_INTEGER;
    const pb = b.priority ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    // created_at oldest first
    const ca = a.created_at.localeCompare(b.created_at);
    if (ca !== 0) return ca;
    // Lexicographic tie-breaker
    return a.id.localeCompare(b.id);
  });
}

/**
 * Check if a task is blocked by non-terminal dependencies.
 * SPEC §8.2: "If the issue state is Todo, do not dispatch when any blocker is non-terminal."
 * In this project, "unclaimed" corresponds to SPEC's "Todo".
 *
 * @param task - The task to check
 * @param getTaskState - Function to look up the state of a task by its id
 * @returns true if task is blocked by any non-terminal task
 */
export function isBlockedByNonTerminal(
  task: TaskMarkdown,
  getTaskState: (taskId: string) => TaskState | undefined,
): boolean {
  if (task.state !== "unclaimed") return false;
  if (!task.blocked_by || task.blocked_by.length === 0) return false;

  for (const blockerId of task.blocked_by) {
    const blockerState = getTaskState(blockerId);
    if (blockerState !== undefined && !isTerminalState(blockerState)) {
      return true;
    }
  }

  return false;
}

/**
 * Fetch eligible candidate tasks for dispatch.
 * Filters to unclaimed tasks that are not already claimed or running,
 * and not blocked by non-terminal dependencies.
 *
 * @param tasks - All known tasks
 * @param claimedIds - Set of task ids currently claimed
 * @param runningIds - Set of task ids currently running
 * @param getTaskState - Function to look up the state of a task by its id
 * @returns Filtered list of eligible tasks
 */
export function fetchCandidates(
  tasks: TaskMarkdown[],
  claimedIds: Set<string>,
  runningIds: Set<string>,
  getTaskState: (taskId: string) => TaskState | undefined,
): TaskMarkdown[] {
  const candidates = tasks.filter(
    (t) =>
      t.state === "unclaimed" &&
      !claimedIds.has(t.id) &&
      !runningIds.has(t.id),
  );

  // SPEC §8.2: Filter out tasks blocked by non-terminal dependencies
  const unblocked: TaskMarkdown[] = [];
  for (const task of candidates) {
    if (!isBlockedByNonTerminal(task, getTaskState)) {
      unblocked.push(task);
    }
  }
  return unblocked;
}
