import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import {
  ConnectorFetchError,
  fetchWithRetry,
} from "../connectors/connector-retry.js";
import { GmailConnectorSource } from "../connectors/gmail-connector-source.js";
import { SlackConnectorSource } from "../connectors/slack-connector-source.js";
import { LineWorksConnectorSource } from "../connectors/line-works-connector-source.js";
import { CompositeConnectorSource } from "../connectors/composite-connector-source.js";
import { EnvConnectorCredentialStore } from "../connectors/connector-auth.js";
import type {
  ReadOnlyConnectorSource,
  ReadOnlyConnectorRecord,
} from "../connectors/types.js";

// ---------------------------------------------------------------------------
// Mock global fetch
// ---------------------------------------------------------------------------
const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
    headers: new Headers(),
  } as unknown as Response;
}

// ---------------------------------------------------------------------------
// Credential helpers
// ---------------------------------------------------------------------------

function googleStore(
  accountId = "work-email-primary",
): EnvConnectorCredentialStore {
  const store = new EnvConnectorCredentialStore();
  store.register(accountId, {
    kind: "google",
    credentials: {
      clientId: "test-client-id",
      clientSecret: "test-client-secret",
      accessToken: "test-access-token",
      refreshToken: "test-refresh-token",
    },
  });
  return store;
}

function slackStore(
  accountId = "work-slack-primary",
): EnvConnectorCredentialStore {
  const store = new EnvConnectorCredentialStore();
  store.register(accountId, {
    kind: "slack",
    credentials: { botToken: "xoxb-test-token" },
  });
  return store;
}

const { privateKey: testPrivateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "pkcs1", format: "pem" },
});

function lineWorksStore(
  accountId = "work-line-works-primary",
): EnvConnectorCredentialStore {
  const store = new EnvConnectorCredentialStore();
  store.register(accountId, {
    kind: "line_works",
    credentials: {
      clientId: "test-client-id",
      clientSecret: "test-secret",
      serviceAccountId: "test-sa",
      privateKey: testPrivateKey,
    },
  });
  return store;
}

// ---------------------------------------------------------------------------
// URL-based fetch router helper
// ---------------------------------------------------------------------------

type FetchRoutes = Array<{
  match: (url: string) => boolean;
  response: unknown;
  status?: number;
}>;

function routedFetch(routes: FetchRoutes) {
  return (url: string | URL | Request, _init?: RequestInit) => {
    const urlStr =
      typeof url === "string"
        ? url
        : url instanceof URL
          ? url.toString()
          : (url as Request).url;
    for (const route of routes) {
      if (route.match(urlStr)) {
        return Promise.resolve(jsonResponse(route.response, route.status));
      }
    }
    return Promise.resolve(jsonResponse({ error: "not found" }, 404));
  };
}

// ===========================================================================
// 1. fetchWithRetry edge cases
// ===========================================================================

describe("fetchWithRetry edge cases", () => {
  it("recovers from network error (TypeError) on retry", async () => {
    // First call throws a network error, second call succeeds
    mockFetch
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    const response = await fetchWithRetry(
      "https://api.example.com/test",
      { method: "GET" },
      { maxRetries: 3, baseDelayMs: 1 },
    );

    expect(response.ok).toBe(true);
    const body = await response.json();
    expect(body).toEqual({ ok: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-retryable status codes (401)", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("unauthorized", {
        status: 401,
        statusText: "Unauthorized",
      }),
    );

    await expect(
      fetchWithRetry(
        "https://api.example.com/test",
        { method: "GET" },
        { maxRetries: 3, baseDelayMs: 1 },
      ),
    ).rejects.toThrow(ConnectorFetchError);

    // 401 is not in DEFAULT_RETRYABLE_STATUSES, so fetch should be called only once
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Verify the error properties
    try {
      mockFetch.mockResolvedValueOnce(
        new Response("unauthorized", {
          status: 401,
          statusText: "Unauthorized",
        }),
      );
      await fetchWithRetry(
        "https://api.example.com/test",
        { method: "GET" },
        { maxRetries: 3, baseDelayMs: 1 },
      );
    } catch (err) {
      const fetchErr = err as ConnectorFetchError;
      expect(fetchErr.status).toBe(401);
      expect(fetchErr.retryable).toBe(false);
    }
  });
});

// ===========================================================================
// 2. Gmail body extraction edge cases
// ===========================================================================

describe("Gmail body extraction edge cases", () => {
  it("decodes base64url body from multipart parts when body.data is empty", async () => {
    // "SGVsbG8gV29ybGQ" is base64url for "Hello World"
    const gmailMessage = {
      id: "msg-multipart",
      threadId: "thread-multipart",
      snippet: "Fallback snippet",
      internalDate: "1712000000000",
      payload: {
        headers: [
          { name: "Subject", value: "Multipart Test" },
          { name: "From", value: "sender@example.com" },
          { name: "Date", value: "2026-04-01T00:00:00Z" },
        ],
        body: {}, // no data field
        parts: [
          {
            mimeType: "text/plain",
            body: { data: "SGVsbG8gV29ybGQ" },
          },
          {
            mimeType: "text/html",
            body: { data: "PGI-SGVsbG8gV29ybGQ8L2I-" },
          },
        ],
      },
    };

    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("/messages?"),
          response: { messages: [{ id: "msg-multipart", threadId: "thread-multipart" }] },
        },
        {
          match: (url) => url.includes("/messages/msg-multipart"),
          response: gmailMessage,
        },
      ]),
    );

    const source = new GmailConnectorSource(googleStore());
    const records = await source.list("email", { limit: 5 });

    expect(records).toHaveLength(1);
    expect(records[0].text).toContain("Hello World");
    // Should NOT fall back to snippet
    expect(records[0].text).not.toContain("Fallback snippet");
  });

  it("falls back to snippet when no body.data and no parts", async () => {
    const gmailMessage = {
      id: "msg-snippet",
      threadId: "thread-snippet",
      snippet: "This is the snippet text",
      internalDate: "1712000000000",
      payload: {
        headers: [
          { name: "Subject", value: "Snippet Test" },
          { name: "Date", value: "2026-04-01T00:00:00Z" },
        ],
        body: {}, // no data field
        // no parts array
      },
    };

    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("/messages?"),
          response: { messages: [{ id: "msg-snippet", threadId: "thread-snippet" }] },
        },
        {
          match: (url) => url.includes("/messages/msg-snippet"),
          response: gmailMessage,
        },
      ]),
    );

    const source = new GmailConnectorSource(googleStore());
    const records = await source.list("email", { limit: 5 });

    expect(records).toHaveLength(1);
    expect(records[0].text).toContain("This is the snippet text");
  });
});

// ===========================================================================
// 3. Slack error handling edge cases
// ===========================================================================

describe("Slack error handling edge cases", () => {
  it("throws on Slack API error response (ok: false)", async () => {
    // conversations.list succeeds, but conversations.history returns an error
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("conversations.list"),
          response: {
            ok: true,
            channels: [{ id: "C123", name: "general", is_member: true }],
          },
        },
        {
          match: (url) => url.includes("conversations.history"),
          response: { ok: false, error: "channel_not_found" },
        },
      ]),
    );

    const source = new SlackConnectorSource(slackStore());

    await expect(source.list("slack", { limit: 10 })).rejects.toThrow(
      /channel_not_found/,
    );
  });
});

// ===========================================================================
// 4. LINE WORKS token caching edge cases
// ===========================================================================

describe("LINE WORKS token caching edge cases", () => {
  it("reuses cached token within expiry (token endpoint called only once)", async () => {
    // Track calls to the token endpoint specifically
    const tokenEndpointCalls: string[] = [];

    mockFetch.mockImplementation(
      (url: string | URL | Request, _init?: RequestInit) => {
        const urlStr =
          typeof url === "string"
            ? url
            : url instanceof URL
              ? url.toString()
              : (url as Request).url;

        if (urlStr.includes("auth.worksmobile.com")) {
          tokenEndpointCalls.push(urlStr);
          return Promise.resolve(
            jsonResponse({ access_token: "cached-token", expires_in: 3600 }),
          );
        }
        if (urlStr.includes("/bots/channels?")) {
          return Promise.resolve(
            jsonResponse({
              channels: [{ channelId: "ch-1", channelName: "General" }],
            }),
          );
        }
        if (urlStr.includes("/bots/channels/ch-1/messages")) {
          return Promise.resolve(
            jsonResponse({
              messages: [
                {
                  messageId: "lw-msg-1",
                  channelId: "ch-1",
                  content: { type: "text", text: "Hello" },
                  createdTime: "2026-04-01T00:00:00Z",
                },
              ],
            }),
          );
        }
        return Promise.resolve(jsonResponse({ error: "not found" }, 404));
      },
    );

    const source = new LineWorksConnectorSource(lineWorksStore());

    // First call: should hit token endpoint + API
    const records1 = await source.list("line_works", { limit: 5 });
    expect(records1).toHaveLength(1);
    expect(tokenEndpointCalls).toHaveLength(1);

    // Second call: should reuse cached token (token endpoint NOT called again)
    const records2 = await source.list("line_works", { limit: 5 });
    expect(records2).toHaveLength(1);
    expect(tokenEndpointCalls).toHaveLength(1); // still 1, not 2
  });
});

// ===========================================================================
// 5. CompositeConnectorSource with mixed sources
// ===========================================================================

describe("CompositeConnectorSource with mixed sources", () => {
  it("registered source takes priority over fallback for matching kind", async () => {
    const emailRecord: ReadOnlyConnectorRecord = {
      id: "registered-email-1",
      kind: "email",
      accountId: "test-account",
      capturedAt: new Date().toISOString(),
      text: "from registered source",
    };

    const fallbackRecord: ReadOnlyConnectorRecord = {
      id: "fallback-email-1",
      kind: "email",
      accountId: "test-account",
      capturedAt: new Date().toISOString(),
      text: "from fallback source",
    };

    const registeredSource: ReadOnlyConnectorSource = {
      list: vi.fn().mockResolvedValue([emailRecord]),
    };

    const fallbackSource: ReadOnlyConnectorSource = {
      list: vi.fn().mockResolvedValue([fallbackRecord]),
    };

    const composite = new CompositeConnectorSource({
      fallback: fallbackSource,
    });
    composite.register("email", registeredSource);

    const result = await composite.list("email");

    // Registered source should be used
    expect(result).toEqual([emailRecord]);
    expect(registeredSource.list).toHaveBeenCalledTimes(1);
    expect(registeredSource.list).toHaveBeenCalledWith("email", undefined);

    // Fallback should NOT be called
    expect(fallbackSource.list).not.toHaveBeenCalled();
  });
});
