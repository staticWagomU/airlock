import type { ProviderUsageSnapshot } from "@symphony/shared";

/**
 * Usage Fetcher interface.
 * Each LLM provider implements this to report usage snapshots.
 */
export interface ProviderUsageFetcher {
  readonly providerId: string;
  fetch(): Promise<ProviderUsageSnapshot>;
}

/**
 * Clamp a numeric value to [0, 100] range.
 */
export function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

/**
 * Build an error snapshot with empty windows.
 * Used when fetch fails or returns non-OK status.
 */
export function buildErrorSnapshot(
  provider: string,
  displayName: string,
  error: string,
): ProviderUsageSnapshot {
  return {
    provider: provider as ProviderUsageSnapshot["provider"],
    displayName,
    windows: [],
    error,
  };
}

/**
 * Fetch with timeout using AbortController.
 * @param url - Request URL
 * @param init - Request init options
 * @param timeoutMs - Timeout in milliseconds (default 5000)
 * @param fetchFn - Fetch function (for DI/testing)
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = 5000,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
