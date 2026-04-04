import type { ProviderUsageSnapshot, UsageSummary } from "@symphony/shared";
import type { ProviderUsageFetcher } from "./usage-fetcher.js";
import { buildErrorSnapshot } from "./usage-fetcher.js";

/**
 * UsageMonitor polls registered fetchers on a fixed interval and
 * notifies listeners with aggregated usage summaries.
 *
 * Usage monitoring is best-effort: individual fetcher failures
 * produce error snapshots rather than throwing.
 */
export class UsageMonitor {
  private readonly fetchers: ProviderUsageFetcher[];
  private readonly intervalMs: number;
  private timer?: ReturnType<typeof setInterval>;
  private readonly listeners: Set<(summary: UsageSummary) => void> = new Set();
  private lastSummary?: UsageSummary;

  constructor(
    fetchers: ProviderUsageFetcher[],
    intervalMs: number = 300_000,
  ) {
    this.fetchers = fetchers;
    this.intervalMs = intervalMs;
  }

  /**
   * Start polling. Executes an immediate poll followed by periodic intervals.
   */
  start(): void {
    this.poll();
    this.timer = setInterval(() => this.poll(), this.intervalMs);
  }

  /**
   * Stop polling and clear the interval timer.
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /**
   * Register a listener for usage summary updates.
   * If a summary already exists, the listener is notified immediately.
   * Returns an unsubscribe function.
   */
  onUpdate(listener: (summary: UsageSummary) => void): () => void {
    this.listeners.add(listener);
    if (this.lastSummary) {
      listener(this.lastSummary);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Poll all fetchers in parallel using Promise.allSettled.
   * Converts rejected promises into error snapshots.
   */
  private async poll(): Promise<void> {
    const results = await Promise.allSettled(
      this.fetchers.map((f) => f.fetch()),
    );

    const providers: ProviderUsageSnapshot[] = results.map((result, i) => {
      if (result.status === "fulfilled") {
        return result.value;
      }
      // Rejected: build error snapshot
      const fetcher = this.fetchers[i]!;
      const message =
        result.reason instanceof Error
          ? result.reason.message
          : "Unknown error";
      return buildErrorSnapshot(fetcher.providerId, fetcher.providerId, message);
    });

    const summary: UsageSummary = {
      updatedAt: Date.now(),
      providers,
    };

    this.lastSummary = summary;

    for (const listener of this.listeners) {
      listener(summary);
    }
  }
}
