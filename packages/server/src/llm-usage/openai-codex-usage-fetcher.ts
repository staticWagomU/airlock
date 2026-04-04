import type { ProviderUsageSnapshot, UsageWindow } from "@symphony/shared";
import {
  type ProviderUsageFetcher,
  buildErrorSnapshot,
  clampPercent,
  fetchWithTimeout,
} from "./usage-fetcher.js";

const CODEX_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
const DISPLAY_NAME = "Codex";
const PROVIDER_ID = "openai-codex" as const;

type CodexUsageResponse = {
  rate_limit?: {
    primary_window?: {
      limit_window_seconds?: number;
      used_percent?: number;
      reset_at?: number;
    };
    secondary_window?: {
      limit_window_seconds?: number;
      used_percent?: number;
      reset_at?: number;
    };
  };
  plan_type?: string;
};

/**
 * Derive a human-readable label for the secondary window.
 * - >= 168 hours (7 days) -> "Week"
 * - >= 24 hours -> "24h"
 * - < 24 hours -> "${hours}h"
 */
function resolveSecondaryWindowLabel(windowHours: number): string {
  if (windowHours >= 168) {
    return "Week";
  }
  if (windowHours >= 24) {
    return "24h";
  }
  return `${windowHours}h`;
}

export class OpenAICodexUsageFetcher implements ProviderUsageFetcher {
  readonly providerId = PROVIDER_ID;

  constructor(
    private readonly oauthToken: string,
    private readonly accountId?: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async fetch(): Promise<ProviderUsageSnapshot> {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.oauthToken}`,
        "User-Agent": "Symphony",
        Accept: "application/json",
      };

      if (this.accountId) {
        headers["ChatGPT-Account-Id"] = this.accountId;
      }

      const res = await fetchWithTimeout(
        CODEX_USAGE_URL,
        { method: "GET", headers },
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

      const data = (await res.json()) as CodexUsageResponse;
      const windows: UsageWindow[] = [];

      if (data.rate_limit?.primary_window) {
        const pw = data.rate_limit.primary_window;
        const windowHours = Math.round(
          (pw.limit_window_seconds ?? 10800) / 3600,
        );
        windows.push({
          label: `${windowHours}h`,
          usedPercent: clampPercent(pw.used_percent ?? 0),
          resetAt: pw.reset_at ? pw.reset_at * 1000 : undefined,
        });
      }

      if (data.rate_limit?.secondary_window) {
        const sw = data.rate_limit.secondary_window;
        const windowHours = Math.round(
          (sw.limit_window_seconds ?? 86400) / 3600,
        );
        const label = resolveSecondaryWindowLabel(windowHours);
        windows.push({
          label,
          usedPercent: clampPercent(sw.used_percent ?? 0),
          resetAt: sw.reset_at ? sw.reset_at * 1000 : undefined,
        });
      }

      return {
        provider: PROVIDER_ID,
        displayName: DISPLAY_NAME,
        windows,
        plan: data.plan_type,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown error";
      return buildErrorSnapshot(PROVIDER_ID, DISPLAY_NAME, message);
    }
  }
}
