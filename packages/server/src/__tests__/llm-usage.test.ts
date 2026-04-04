import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampPercent,
  buildErrorSnapshot,
  fetchWithTimeout,
} from "../llm-usage/usage-fetcher.js";
import { OpenAICodexUsageFetcher } from "../llm-usage/openai-codex-usage-fetcher.js";
import { AnthropicUsageFetcher } from "../llm-usage/anthropic-usage-fetcher.js";
import { UsageMonitor } from "../llm-usage/usage-monitor.js";
import type { ProviderUsageFetcher } from "../llm-usage/usage-fetcher.js";

// ============================================================
// Helper: mock Response builder
// ============================================================
function makeResponse(status: number, body: unknown): Response {
  const bodyStr = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(bodyStr, {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ============================================================
// 1. Utility tests
// ============================================================
describe("usage-fetcher utilities", () => {
  describe("clampPercent", () => {
    it("clamps negative values to 0", () => {
      expect(clampPercent(-10)).toBe(0);
    });

    it("clamps values above 100 to 100", () => {
      expect(clampPercent(150)).toBe(100);
    });

    it("passes through values in range", () => {
      expect(clampPercent(50)).toBe(50);
    });

    it("handles 0 boundary", () => {
      expect(clampPercent(0)).toBe(0);
    });

    it("handles 100 boundary", () => {
      expect(clampPercent(100)).toBe(100);
    });
  });

  describe("buildErrorSnapshot", () => {
    it("returns a snapshot with error and empty windows", () => {
      const snap = buildErrorSnapshot("openai-codex", "Codex", "connection failed");
      expect(snap).toEqual({
        provider: "openai-codex",
        displayName: "Codex",
        windows: [],
        error: "connection failed",
      });
    });
  });

  describe("fetchWithTimeout", () => {
    it("returns response when fetch completes within timeout", async () => {
      const mockFetch = vi.fn(async () => makeResponse(200, { ok: true }));
      const res = await fetchWithTimeout(
        "https://example.com",
        { method: "GET" },
        5000,
        mockFetch as unknown as typeof fetch,
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toEqual({ ok: true });
    });

    it("aborts when fetch exceeds timeout", async () => {
      const mockFetch = vi.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("The operation was aborted.", "AbortError"));
            });
          }),
      );

      await expect(
        fetchWithTimeout(
          "https://example.com",
          { method: "GET" },
          10,
          mockFetch as unknown as typeof fetch,
        ),
      ).rejects.toThrow();
    });
  });
});

// ============================================================
// 2. OpenAICodexUsageFetcher tests
// ============================================================
describe("OpenAICodexUsageFetcher", () => {
  it("parses primary + secondary window correctly", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        rate_limit: {
          primary_window: {
            limit_window_seconds: 10800,
            used_percent: 35.5,
            reset_at: 1700000000,
          },
          secondary_window: {
            limit_window_seconds: 86400,
            used_percent: 75,
            reset_at: 1700050000,
          },
        },
        plan_type: "Plus",
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      "test-account",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.provider).toBe("openai-codex");
    expect(result.displayName).toBe("Codex");
    expect(result.plan).toBe("Plus");
    expect(result.windows).toEqual([
      { label: "3h", usedPercent: 35.5, resetAt: 1700000000000 },
      { label: "24h", usedPercent: 75, resetAt: 1700050000000 },
    ]);
  });

  it("handles primary_window only (no secondary)", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        rate_limit: {
          primary_window: {
            limit_window_seconds: 10800,
            used_percent: 20,
            reset_at: 1700000000,
          },
        },
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows).toHaveLength(1);
    expect(result.windows[0]).toEqual({
      label: "3h",
      usedPercent: 20,
      resetAt: 1700000000000,
    });
  });

  it("reflects plan_type in result", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        plan_type: "Pro",
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.plan).toBe("Pro");
    expect(result.windows).toEqual([]);
  });

  it("returns error snapshot on HTTP 401", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(401, { error: "unauthorized" }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "bad-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.error).toBeDefined();
    expect(result.windows).toEqual([]);
  });

  it("returns error snapshot on HTTP 500", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(500, { error: "internal error" }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.error).toBe("HTTP 500");
    expect(result.windows).toEqual([]);
  });

  it("returns error snapshot on network error", async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error("Network error");
    });

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.error).toBe("Network error");
    expect(result.windows).toEqual([]);
  });

  it("converts reset_at from seconds to milliseconds", async () => {
    const resetAtSeconds = 1700000000;
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        rate_limit: {
          primary_window: {
            limit_window_seconds: 10800,
            used_percent: 10,
            reset_at: resetAtSeconds,
          },
        },
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows[0]!.resetAt).toBe(resetAtSeconds * 1000);
  });

  it("derives 3h label from limit_window_seconds", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        rate_limit: {
          primary_window: {
            limit_window_seconds: 10800,
            used_percent: 10,
          },
        },
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows[0]!.label).toBe("3h");
  });

  it("derives 24h label for secondary window with 86400 seconds", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        rate_limit: {
          secondary_window: {
            limit_window_seconds: 86400,
            used_percent: 50,
          },
        },
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows[0]!.label).toBe("24h");
  });

  it("derives Week label for secondary window >= 168 hours", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        rate_limit: {
          secondary_window: {
            limit_window_seconds: 604800,
            used_percent: 30,
          },
        },
      }),
    );

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows[0]!.label).toBe("Week");
  });

  it("sends ChatGPT-Account-Id header when accountId is provided", async () => {
    const mockFetch = vi.fn(async (_url: unknown, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      expect(headers["ChatGPT-Account-Id"]).toBe("my-account");
      return makeResponse(200, {});
    });

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      "my-account",
      mockFetch as unknown as typeof fetch,
    );
    await fetcher.fetch();

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not send ChatGPT-Account-Id header when accountId is undefined", async () => {
    const mockFetch = vi.fn(async (_url: unknown, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      expect(headers["ChatGPT-Account-Id"]).toBeUndefined();
      return makeResponse(200, {});
    });

    const fetcher = new OpenAICodexUsageFetcher(
      "test-token",
      undefined,
      mockFetch as unknown as typeof fetch,
    );
    await fetcher.fetch();

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

// ============================================================
// 3. AnthropicUsageFetcher tests
// ============================================================
describe("AnthropicUsageFetcher", () => {
  it("parses oauth usage windows correctly", async () => {
    const fiveHourReset = "2026-01-08T00:00:00Z";
    const weekReset = "2026-01-12T00:00:00Z";
    const mockFetch = vi.fn(async (_url: unknown, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer test-token");
      expect(headers["anthropic-beta"]).toBe("oauth-2025-04-20");

      return makeResponse(200, {
        five_hour: { utilization: 18, resets_at: fiveHourReset },
        seven_day: { utilization: 54, resets_at: weekReset },
      });
    });

    const fetcher = new AnthropicUsageFetcher(
      "test-token",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.provider).toBe("anthropic");
    expect(result.displayName).toBe("Claude");
    expect(result.windows).toEqual([
      {
        label: "5h",
        usedPercent: 18,
        resetAt: new Date(fiveHourReset).getTime(),
      },
      {
        label: "Week",
        usedPercent: 54,
        resetAt: new Date(weekReset).getTime(),
      },
    ]);
  });

  it("clamps utilization values", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(200, {
        five_hour: { utilization: -5 },
        seven_day: { utilization: 140 },
      }),
    );

    const fetcher = new AnthropicUsageFetcher(
      "test-token",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows).toEqual([
      { label: "5h", usedPercent: 0, resetAt: undefined },
      { label: "Week", usedPercent: 100, resetAt: undefined },
    ]);
  });

  it("returns error snapshot on HTTP 401", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(401, { error: "unauthorized" }),
    );

    const fetcher = new AnthropicUsageFetcher(
      "bad-token",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.error).toBeDefined();
    expect(result.windows).toEqual([]);
  });

  it("returns error snapshot on HTTP 500", async () => {
    const mockFetch = vi.fn(async () =>
      makeResponse(500, { error: "internal error" }),
    );

    const fetcher = new AnthropicUsageFetcher(
      "test-token",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.error).toBe("HTTP 500");
    expect(result.windows).toEqual([]);
  });

  it("returns error snapshot on network error", async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error("fetch failed");
    });

    const fetcher = new AnthropicUsageFetcher(
      "test-token",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.error).toBe("fetch failed");
    expect(result.windows).toEqual([]);
  });

  it("handles empty response body (no windows)", async () => {
    const mockFetch = vi.fn(async () => makeResponse(200, {}));

    const fetcher = new AnthropicUsageFetcher(
      "test-token",
      mockFetch as unknown as typeof fetch,
    );
    const result = await fetcher.fetch();

    expect(result.windows).toEqual([]);
    expect(result.error).toBeUndefined();
  });
});

// ============================================================
// 4. UsageMonitor tests
// ============================================================
describe("UsageMonitor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls poll immediately on start and then on interval", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [{ label: "3h", usedPercent: 10 }],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 1000);
    const listener = vi.fn();
    monitor.onUpdate(listener);

    monitor.start();

    // Initial poll
    await vi.advanceTimersByTimeAsync(0);
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    // Second poll after interval
    await vi.advanceTimersByTimeAsync(1000);
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);

    monitor.stop();
  });

  it("stops polling when stop is called", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 500);
    monitor.start();

    await vi.advanceTimersByTimeAsync(0);
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(1);

    monitor.stop();

    await vi.advanceTimersByTimeAsync(1000);
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(1);
  });

  it("notifies new listener with latest summary immediately", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "anthropic",
      fetch: vi.fn(async () => ({
        provider: "anthropic" as const,
        displayName: "Claude",
        windows: [{ label: "5h", usedPercent: 25 }],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 10000);
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);

    // Register a new listener after poll completed
    const lateListener = vi.fn();
    monitor.onUpdate(lateListener);

    // Should receive the latest summary immediately
    expect(lateListener).toHaveBeenCalledTimes(1);
    expect(lateListener).toHaveBeenCalledWith(
      expect.objectContaining({
        updatedAt: expect.any(Number),
        providers: expect.arrayContaining([
          expect.objectContaining({ provider: "anthropic" }),
        ]),
      }),
    );

    monitor.stop();
  });

  it("unsubscribes listener when returned function is called", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 500);
    const listener = vi.fn();
    const unsubscribe = monitor.onUpdate(listener);

    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();

    await vi.advanceTimersByTimeAsync(500);
    // listener should not be called again after unsubscribe
    expect(listener).toHaveBeenCalledTimes(1);

    monitor.stop();
  });

  it("executes multiple fetchers in parallel", async () => {
    const fetcher1: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [{ label: "3h", usedPercent: 10 }],
      })),
    };

    const fetcher2: ProviderUsageFetcher = {
      providerId: "anthropic",
      fetch: vi.fn(async () => ({
        provider: "anthropic" as const,
        displayName: "Claude",
        windows: [{ label: "5h", usedPercent: 25 }],
      })),
    };

    const monitor = new UsageMonitor([fetcher1, fetcher2], 5000);
    const listener = vi.fn();
    monitor.onUpdate(listener);

    monitor.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(fetcher1.fetch).toHaveBeenCalledTimes(1);
    expect(fetcher2.fetch).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    const summary = listener.mock.calls[0]![0];
    expect(summary.providers).toHaveLength(2);

    monitor.stop();
  });

  it("stop() 後に start() で再開すると即時 poll が実行される", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [{ label: "3h", usedPercent: 10 }],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 5000);
    const listener = vi.fn();
    monitor.onUpdate(listener);

    // First start
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(1);

    monitor.stop();

    // Restart
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(2);

    monitor.stop();
  });

  it("stop() → start() サイクルを複数回繰り返しても正常に動作する", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 5000);
    const listener = vi.fn();
    monitor.onUpdate(listener);

    // Cycle 1
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(1);
    monitor.stop();

    // Cycle 2
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(2);
    monitor.stop();

    // Cycle 3
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(3);
    monitor.stop();

    // Each cycle should have triggered one immediate poll
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(3);
  });

  it("stop() 後の interval polling が停止していることの確認", async () => {
    const mockFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => ({
        provider: "openai-codex" as const,
        displayName: "Codex",
        windows: [],
      })),
    };

    const monitor = new UsageMonitor([mockFetcher], 500);
    const listener = vi.fn();
    monitor.onUpdate(listener);

    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(1);

    monitor.stop();

    // Advance time well past multiple intervals
    await vi.advanceTimersByTimeAsync(5000);

    // Listener should not have been called again after stop
    expect(listener).toHaveBeenCalledTimes(1);
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(1);
  });

  it("continues other fetchers when one fails", async () => {
    const failingFetcher: ProviderUsageFetcher = {
      providerId: "openai-codex",
      fetch: vi.fn(async () => {
        throw new Error("fetch exploded");
      }),
    };

    const workingFetcher: ProviderUsageFetcher = {
      providerId: "anthropic",
      fetch: vi.fn(async () => ({
        provider: "anthropic" as const,
        displayName: "Claude",
        windows: [{ label: "5h", usedPercent: 50 }],
      })),
    };

    const monitor = new UsageMonitor([failingFetcher, workingFetcher], 5000);
    const listener = vi.fn();
    monitor.onUpdate(listener);

    monitor.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(listener).toHaveBeenCalledTimes(1);
    const summary = listener.mock.calls[0]![0];
    expect(summary.providers).toHaveLength(2);

    // The failing one should have an error
    const failedProvider = summary.providers.find(
      (p: { provider: string }) => p.provider === "openai-codex",
    );
    expect(failedProvider?.error).toBe("fetch exploded");

    // The working one should be fine
    const workingProvider = summary.providers.find(
      (p: { provider: string }) => p.provider === "anthropic",
    );
    expect(workingProvider?.error).toBeUndefined();
    expect(workingProvider?.windows).toHaveLength(1);

    monitor.stop();
  });
});
