import type { ProviderUsageSnapshot, UsageWindow } from "@symphony/shared";
import {
  type ProviderUsageFetcher,
  buildErrorSnapshot,
  clampPercent,
  fetchWithTimeout,
} from "./usage-fetcher.js";

const ANTHROPIC_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const DISPLAY_NAME = "Claude";
const PROVIDER_ID = "anthropic" as const;

type AnthropicUsageResponse = {
  five_hour?: { utilization?: number; resets_at?: string };
  seven_day?: { utilization?: number; resets_at?: string };
};

/**
 * Build UsageWindow array from the Anthropic usage response.
 */
function buildAnthropicWindows(data: AnthropicUsageResponse): UsageWindow[] {
  const windows: UsageWindow[] = [];

  if (data.five_hour?.utilization !== undefined) {
    windows.push({
      label: "5h",
      usedPercent: clampPercent(data.five_hour.utilization),
      resetAt: data.five_hour.resets_at
        ? new Date(data.five_hour.resets_at).getTime()
        : undefined,
    });
  }

  if (data.seven_day?.utilization !== undefined) {
    windows.push({
      label: "Week",
      usedPercent: clampPercent(data.seven_day.utilization),
      resetAt: data.seven_day.resets_at
        ? new Date(data.seven_day.resets_at).getTime()
        : undefined,
    });
  }

  return windows;
}

export class AnthropicUsageFetcher implements ProviderUsageFetcher {
  readonly providerId = PROVIDER_ID;

  constructor(
    private readonly oauthToken: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async fetch(): Promise<ProviderUsageSnapshot> {
    try {
      const res = await fetchWithTimeout(
        ANTHROPIC_USAGE_URL,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${this.oauthToken}`,
            "User-Agent": "Symphony",
            Accept: "application/json",
            "anthropic-version": "2023-06-01",
            "anthropic-beta": "oauth-2025-04-20",
          },
        },
        5000,
        this.fetchFn,
      );

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return buildErrorSnapshot(PROVIDER_ID, DISPLAY_NAME, "Token expired");
        }
        return buildErrorSnapshot(
          PROVIDER_ID,
          DISPLAY_NAME,
          `HTTP ${res.status}`,
        );
      }

      const data = (await res.json()) as AnthropicUsageResponse;
      const windows = buildAnthropicWindows(data);

      return {
        provider: PROVIDER_ID,
        displayName: DISPLAY_NAME,
        windows,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown error";
      return buildErrorSnapshot(PROVIDER_ID, DISPLAY_NAME, message);
    }
  }
}
