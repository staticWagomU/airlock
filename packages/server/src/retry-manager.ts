import type { RetryEntry, TaskMarkdown } from "@symphony/shared";

export interface RetryManagerDeps {
  maxRetryBackoffMs: number;
  fetchTask: (taskId: string) => Promise<TaskMarkdown | undefined>;
  isActiveState: (state: string) => boolean;
  hasAvailableSlot: (task: TaskMarkdown) => boolean;
  dispatch: (tasks: TaskMarkdown[]) => Promise<void>;
  releaseClaim: (taskId: string) => void;
}

export class RetryManager {
  private retryAttempts: Map<string, RetryEntry> = new Map();
  private retryHistory: Map<string, number> = new Map();
  private readonly deps: RetryManagerDeps;

  constructor(deps: RetryManagerDeps) {
    this.deps = deps;
  }

  getRetryAttempts(): Map<string, RetryEntry> {
    return this.retryAttempts;
  }

  getHistoryCount(taskId: string): number | undefined {
    return this.retryHistory.get(taskId);
  }

  setHistoryCount(taskId: string, count: number): void {
    this.retryHistory.set(taskId, count);
  }

  scheduleRetry(
    taskId: string,
    identifier: string,
    attempt: number,
    error: string | null,
    isContinuation: boolean,
  ): void {
    const existing = this.retryAttempts.get(taskId);
    if (existing?.timerHandle != null) {
      clearTimeout(existing.timerHandle as ReturnType<typeof setTimeout>);
    }

    const delay = isContinuation
      ? 1000
      : Math.min(
          10000 * 2 ** (attempt - 1),
          this.deps.maxRetryBackoffMs,
        );

    const timerHandle = setTimeout(() => {
      this.handleRetryFired(taskId).catch(() => {});
    }, delay);

    this.retryAttempts.set(taskId, {
      taskId,
      identifier,
      attempt,
      dueAtMs: Date.now() + delay,
      timerHandle,
      error,
      isContinuation,
    });
  }

  async handleRetryFired(taskId: string): Promise<void> {
    this.retryAttempts.delete(taskId);

    try {
      const task = await this.deps.fetchTask(taskId);

      if (!task) {
        this.deps.releaseClaim(taskId);
        return;
      }

      if (!this.deps.isActiveState(task.state)) {
        this.deps.releaseClaim(taskId);
        return;
      }

      if (this.deps.hasAvailableSlot(task)) {
        await this.deps.dispatch([task]);
      } else {
        const attempt = this.retryHistory.get(taskId) ?? 1;
        this.scheduleRetry(
          taskId,
          task.id,
          attempt,
          "no available slots",
          false,
        );
      }
    } catch {
      this.deps.releaseClaim(taskId);
    }
  }

  /**
   * Increment history count and schedule a retry in one call.
   * For continuation retries (isContinuation=true), attempt is always 1.
   */
  scheduleWithBackoff(
    taskId: string,
    identifier: string,
    error: string | null,
    isContinuation: boolean,
  ): void {
    const attempt = isContinuation
      ? 1
      : (this.getHistoryCount(taskId) ?? 0) + 1;
    this.setHistoryCount(taskId, attempt);
    this.scheduleRetry(taskId, identifier, attempt, error, isContinuation);
  }

  clearRetry(taskId: string): void {
    const entry = this.retryAttempts.get(taskId);
    if (entry?.timerHandle != null) {
      clearTimeout(entry.timerHandle as ReturnType<typeof setTimeout>);
    }
    this.retryAttempts.delete(taskId);
  }
}
