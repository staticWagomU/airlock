import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConnectorFetchError,
  fetchWithRetry,
} from "../connectors/connector-retry.js";
import { CompositeConnectorSource } from "../connectors/composite-connector-source.js";
import { EnvConnectorCredentialStore, buildCredentialsFromEnv } from "../connectors/connector-auth.js";
import { refreshGoogleAccessToken } from "../connectors/google-auth.js";
import type { ReadOnlyConnectorSource, ReadOnlyConnectorRecord } from "../connectors/types.js";
import type { ReadOnlyConnectorKind } from "../connectors/read-only-connector.js";
import type { GoogleOAuth2Credentials } from "../connectors/connector-auth.js";

// ---------------------------------------------------------------------------
// 1. ConnectorFetchError
// ---------------------------------------------------------------------------
describe("ConnectorFetchError", () => {
  it("has correct name, status, and retryable properties", () => {
    const err = new ConnectorFetchError("rate limited", 429, true);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(ConnectorFetchError);
    expect(err.name).toBe("ConnectorFetchError");
    expect(err.message).toBe("rate limited");
    expect(err.status).toBe(429);
    expect(err.retryable).toBe(true);

    const nonRetryable = new ConnectorFetchError("forbidden", 403, false);
    expect(nonRetryable.retryable).toBe(false);
    expect(nonRetryable.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// 2. fetchWithRetry
// ---------------------------------------------------------------------------
describe("fetchWithRetry", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns successful response on first try", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: "ok" }), { status: 200 }),
    );

    const response = await fetchWithRetry("https://api.example.com/test", {
      method: "GET",
    });

    expect(response.ok).toBe(true);
    const body = await response.json();
    expect(body).toEqual({ data: "ok" });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries on 500 and succeeds on second attempt", async () => {
    mockFetch
      .mockResolvedValueOnce(
        new Response("error", { status: 500, statusText: "Internal Server Error" }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ recovered: true }), { status: 200 }),
      );

    const response = await fetchWithRetry(
      "https://api.example.com/test",
      { method: "GET" },
      { baseDelayMs: 1, maxRetries: 3 },
    );

    expect(response.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("throws ConnectorFetchError after max retries exhausted", async () => {
    mockFetch.mockResolvedValue(
      new Response("error", { status: 503, statusText: "Service Unavailable" }),
    );

    await expect(
      fetchWithRetry(
        "https://api.example.com/test",
        { method: "GET" },
        { maxRetries: 2, baseDelayMs: 1 },
      ),
    ).rejects.toThrow(ConnectorFetchError);

    // 1 initial + 2 retries = 3 total
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("throws non-retryable ConnectorFetchError for 403", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("forbidden", { status: 403, statusText: "Forbidden" }),
    );

    try {
      await fetchWithRetry("https://api.example.com/test", { method: "GET" });
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ConnectorFetchError);
      const fetchErr = err as ConnectorFetchError;
      expect(fetchErr.status).toBe(403);
      expect(fetchErr.retryable).toBe(false);
    }

    // Should not retry — only 1 call
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("respects Retry-After header", async () => {
    const headers = new Headers({ "retry-after": "1" });
    mockFetch
      .mockResolvedValueOnce(
        new Response("rate limited", {
          status: 429,
          statusText: "Too Many Requests",
          headers,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    const start = Date.now();
    const response = await fetchWithRetry(
      "https://api.example.com/test",
      { method: "GET" },
      { maxRetries: 3, baseDelayMs: 10, maxDelayMs: 5000 },
    );
    const elapsed = Date.now() - start;

    expect(response.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    // Retry-After: 1 means 1000ms delay. Allow some margin.
    expect(elapsed).toBeGreaterThanOrEqual(900);
  });
});

// ---------------------------------------------------------------------------
// 3. CompositeConnectorSource
// ---------------------------------------------------------------------------
describe("CompositeConnectorSource", () => {
  const makeRecord = (
    kind: ReadOnlyConnectorKind,
    id: string,
  ): ReadOnlyConnectorRecord => ({
    id,
    kind,
    accountId: "test-account",
    capturedAt: new Date().toISOString(),
    text: `record ${id}`,
  });

  const makeSource = (
    records: ReadOnlyConnectorRecord[],
  ): ReadOnlyConnectorSource => ({
    list: vi.fn().mockResolvedValue(records),
  });

  it("routes to registered source for matching kind", async () => {
    const emailRecords = [makeRecord("email", "e1"), makeRecord("email", "e2")];
    const emailSource = makeSource(emailRecords);

    const composite = new CompositeConnectorSource();
    composite.register("email", emailSource);

    const result = await composite.list("email");
    expect(result).toEqual(emailRecords);
    expect(emailSource.list).toHaveBeenCalledWith("email", undefined);
  });

  it("falls back to fallback source when no source registered for kind", async () => {
    const fallbackRecords = [makeRecord("slack", "s1")];
    const fallbackSource = makeSource(fallbackRecords);

    const composite = new CompositeConnectorSource({
      fallback: fallbackSource,
    });

    const result = await composite.list("slack");
    expect(result).toEqual(fallbackRecords);
    expect(fallbackSource.list).toHaveBeenCalledWith("slack", undefined);
  });

  it("returns empty array when no source and no fallback", async () => {
    const composite = new CompositeConnectorSource();
    const result = await composite.list("calendar");
    expect(result).toEqual([]);
  });

  it("has() returns true for registered kinds, false otherwise", () => {
    const composite = new CompositeConnectorSource();
    composite.register("email", makeSource([]));

    expect(composite.has("email")).toBe(true);
    expect(composite.has("slack")).toBe(false);
    expect(composite.has("calendar")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 4. EnvConnectorCredentialStore
// ---------------------------------------------------------------------------
describe("EnvConnectorCredentialStore", () => {
  it("stores and retrieves credentials by accountId", () => {
    const store = new EnvConnectorCredentialStore();
    store.register("work-email-primary", {
      kind: "google",
      credentials: {
        clientId: "cid",
        clientSecret: "csecret",
        accessToken: "at",
        refreshToken: "rt",
      },
    });

    const creds = store.get("work-email-primary");
    expect(creds).toBeDefined();
    expect(creds!.kind).toBe("google");
    expect(creds!.credentials).toEqual({
      clientId: "cid",
      clientSecret: "csecret",
      accessToken: "at",
      refreshToken: "rt",
    });
  });

  it("returns undefined for unregistered accountId", () => {
    const store = new EnvConnectorCredentialStore();
    expect(store.get("nonexistent")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 4b. buildCredentialsFromEnv — work/private Google アカウント分離
// ---------------------------------------------------------------------------
describe("buildCredentialsFromEnv", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("work用のみ設定した場合、private-*もwork用クレデンシャルにフォールバックする", () => {
    process.env.SYMPHONY_GOOGLE_CLIENT_ID = "work-cid";
    process.env.SYMPHONY_GOOGLE_CLIENT_SECRET = "work-csecret";
    process.env.SYMPHONY_GOOGLE_REFRESH_TOKEN = "work-rt";

    const store = buildCredentialsFromEnv();

    const workEmail = store.get("work-email-primary");
    expect(workEmail).toBeDefined();
    expect(workEmail!.kind).toBe("google");
    expect((workEmail!.credentials as GoogleOAuth2Credentials).refreshToken).toBe("work-rt");

    // private もフォールバックでwork用が使われる
    const privateEmail = store.get("private-email-primary");
    expect(privateEmail).toBeDefined();
    expect((privateEmail!.credentials as GoogleOAuth2Credentials).refreshToken).toBe("work-rt");
  });

  it("private用環境変数を設定した場合、private-*は別のクレデンシャルになる", () => {
    process.env.SYMPHONY_GOOGLE_CLIENT_ID = "work-cid";
    process.env.SYMPHONY_GOOGLE_CLIENT_SECRET = "work-csecret";
    process.env.SYMPHONY_GOOGLE_REFRESH_TOKEN = "work-rt";

    process.env.SYMPHONY_GOOGLE_PRIVATE_CLIENT_ID = "private-cid";
    process.env.SYMPHONY_GOOGLE_PRIVATE_CLIENT_SECRET = "private-csecret";
    process.env.SYMPHONY_GOOGLE_PRIVATE_REFRESH_TOKEN = "private-rt";
    process.env.SYMPHONY_GOOGLE_PRIVATE_ACCESS_TOKEN = "private-at";

    const store = buildCredentialsFromEnv();

    // work は work用
    const workEmail = store.get("work-email-primary");
    expect(workEmail).toBeDefined();
    expect((workEmail!.credentials as GoogleOAuth2Credentials).clientId).toBe("work-cid");
    expect((workEmail!.credentials as GoogleOAuth2Credentials).refreshToken).toBe("work-rt");

    const workCal = store.get("work-calendar-primary");
    expect(workCal).toBeDefined();
    expect((workCal!.credentials as GoogleOAuth2Credentials).clientId).toBe("work-cid");

    // private は private用
    const privateEmail = store.get("private-email-primary");
    expect(privateEmail).toBeDefined();
    expect((privateEmail!.credentials as GoogleOAuth2Credentials).clientId).toBe("private-cid");
    expect((privateEmail!.credentials as GoogleOAuth2Credentials).clientSecret).toBe("private-csecret");
    expect((privateEmail!.credentials as GoogleOAuth2Credentials).refreshToken).toBe("private-rt");
    expect((privateEmail!.credentials as GoogleOAuth2Credentials).accessToken).toBe("private-at");

    const privateCal = store.get("private-calendar-primary");
    expect(privateCal).toBeDefined();
    expect((privateCal!.credentials as GoogleOAuth2Credentials).clientId).toBe("private-cid");
  });

  it("private用のrefreshTokenだけ未設定の場合、private-*はwork用にフォールバックする", () => {
    process.env.SYMPHONY_GOOGLE_CLIENT_ID = "work-cid";
    process.env.SYMPHONY_GOOGLE_CLIENT_SECRET = "work-csecret";
    process.env.SYMPHONY_GOOGLE_REFRESH_TOKEN = "work-rt";

    // clientIdとsecretはあるがrefreshTokenがない → 不完全なのでフォールバック
    process.env.SYMPHONY_GOOGLE_PRIVATE_CLIENT_ID = "private-cid";
    process.env.SYMPHONY_GOOGLE_PRIVATE_CLIENT_SECRET = "private-csecret";

    const store = buildCredentialsFromEnv();

    const privateEmail = store.get("private-email-primary");
    expect(privateEmail).toBeDefined();
    expect((privateEmail!.credentials as GoogleOAuth2Credentials).clientId).toBe("work-cid");
  });
});

// ---------------------------------------------------------------------------
// 5. Google Auth (refreshGoogleAccessToken)
// ---------------------------------------------------------------------------
describe("Google Auth (refreshGoogleAccessToken)", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const baseCreds: GoogleOAuth2Credentials = {
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
    accessToken: "",
    refreshToken: "test-refresh-token",
  };

  it("sends correct token refresh request and returns access token", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ access_token: "new-access-token", expires_in: 3600 }),
        { status: 200 },
      ),
    );

    const token = await refreshGoogleAccessToken(baseCreds);
    expect(token).toBe("new-access-token");

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/x-www-form-urlencoded",
    });

    const bodyParams = new URLSearchParams(init.body as string);
    expect(bodyParams.get("client_id")).toBe("test-client-id");
    expect(bodyParams.get("client_secret")).toBe("test-client-secret");
    expect(bodyParams.get("refresh_token")).toBe("test-refresh-token");
    expect(bodyParams.get("grant_type")).toBe("refresh_token");
  });

  it("throws ConnectorFetchError on failed refresh", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_grant" }), {
        status: 401,
        statusText: "Unauthorized",
      }),
    );

    await expect(refreshGoogleAccessToken(baseCreds)).rejects.toThrow(
      ConnectorFetchError,
    );

    try {
      mockFetch.mockResolvedValueOnce(
        new Response("bad", { status: 400, statusText: "Bad Request" }),
      );
      await refreshGoogleAccessToken(baseCreds);
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ConnectorFetchError);
      const fetchErr = err as ConnectorFetchError;
      expect(fetchErr.status).toBe(400);
      expect(fetchErr.retryable).toBe(false);
    }
  });
});
