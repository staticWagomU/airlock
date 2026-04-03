import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { EnvConnectorCredentialStore } from "../connectors/connector-auth.js";
import { GmailConnectorSource } from "../connectors/gmail-connector-source.js";
import { SlackConnectorSource } from "../connectors/slack-connector-source.js";
import { GoogleCalendarConnectorSource } from "../connectors/google-calendar-connector-source.js";
import { LineWorksConnectorSource } from "../connectors/line-works-connector-source.js";

// ---------------------------------------------------------------------------
// Mock global fetch
// ---------------------------------------------------------------------------
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

afterEach(() => {
  vi.restoreAllMocks();
  // Re-stub after restoreAllMocks clears it
  vi.stubGlobal("fetch", mockFetch);
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal Response-like object that fetchWithRetry / source code expects. */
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

function googleStore(accountId = "work-email-primary"): EnvConnectorCredentialStore {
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

function slackStore(accountId = "work-slack-primary"): EnvConnectorCredentialStore {
  const store = new EnvConnectorCredentialStore();
  store.register(accountId, {
    kind: "slack",
    credentials: { botToken: "xoxb-test-token" },
  });
  return store;
}

function calendarStore(accountId = "work-calendar-primary"): EnvConnectorCredentialStore {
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

// Generate a real RSA key pair once for LINE WORKS JWT signing
const { privateKey: testPrivateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "pkcs1", format: "pem" },
});

function lineWorksStore(accountId = "work-line-works-primary"): EnvConnectorCredentialStore {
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
// Mock API response factories
// ---------------------------------------------------------------------------

function gmailListResponse(ids: string[]) {
  return {
    messages: ids.map((id) => ({ id, threadId: `thread-${id}` })),
  };
}

function gmailMessageResponse(id: string) {
  return {
    id,
    threadId: `thread-${id}`,
    snippet: "Hello world",
    internalDate: "1712000000000",
    payload: {
      headers: [
        { name: "Subject", value: "Test Subject" },
        { name: "From", value: "sender@example.com" },
        { name: "Date", value: "2026-04-01T00:00:00Z" },
      ],
      body: { data: "SGVsbG8gd29ybGQ" }, // base64url for "Hello world"
    },
  };
}

function slackConversationsListResponse(channels: Array<{ id: string; name: string; is_member: boolean }>) {
  return { ok: true, channels };
}

function slackConversationsHistoryResponse(messages: Array<{ type: string; ts: string; user: string; text: string }>) {
  return { ok: true, messages };
}

function calendarEventsResponse(items: unknown[]) {
  return { items };
}

function calendarEventItem(id: string) {
  return {
    id,
    summary: "Team Meeting",
    start: { dateTime: "2026-04-01T10:00:00Z" },
    end: { dateTime: "2026-04-01T11:00:00Z" },
    organizer: { email: "org@example.com", displayName: "Organizer" },
    updated: "2026-04-01T00:00:00Z",
    status: "confirmed",
  };
}

function lineWorksTokenResponse() {
  return { access_token: "test-lw-token", expires_in: 3600 };
}

function lineWorksChannelsResponse(channels: Array<{ channelId: string; channelName: string }>) {
  return { channels };
}

function lineWorksMessagesResponse(messages: unknown[]) {
  return { messages };
}

function lineWorksMessageItem(msgId: string, channelId: string) {
  return {
    messageId: msgId,
    channelId,
    content: { type: "text", text: "Hello LINE WORKS" },
    createdTime: "2026-04-01T00:00:00Z",
  };
}

// ---------------------------------------------------------------------------
// URL-based fetch router helper
// ---------------------------------------------------------------------------

type FetchRoutes = Array<{ match: (url: string) => boolean; response: unknown }>;

function routedFetch(routes: FetchRoutes) {
  return (url: string | URL | Request, _init?: RequestInit) => {
    const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : (url as Request).url;
    for (const route of routes) {
      if (route.match(urlStr)) {
        return Promise.resolve(jsonResponse(route.response));
      }
    }
    return Promise.resolve(jsonResponse({ error: "not found" }, 404));
  };
}

// ===========================================================================
// Gmail Connector Source
// ===========================================================================

describe("GmailConnectorSource", () => {
  it("returns empty array for non-matching kind", async () => {
    const source = new GmailConnectorSource(googleStore());
    const result = await source.list("slack");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns empty array when no credentials found", async () => {
    const emptyStore = new EnvConnectorCredentialStore();
    const source = new GmailConnectorSource(emptyStore);
    const result = await source.list("email");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches and converts records correctly", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("/messages?"),
          response: gmailListResponse(["msg-1"]),
        },
        {
          match: (url) => url.includes("/messages/msg-1"),
          response: gmailMessageResponse("msg-1"),
        },
      ]),
    );

    const source = new GmailConnectorSource(googleStore());
    const records = await source.list("email", { limit: 5 });

    expect(records).toHaveLength(1);
    const rec = records[0];
    expect(rec.id).toBe("msg-1");
    expect(rec.kind).toBe("email");
    expect(rec.accountId).toBe("work-email-primary");
    expect(rec.title).toBe("Test Subject");
    expect(rec.text).toContain("From: sender@example.com");
    expect(rec.text).toContain("Hello world");
    expect(rec.sourceRef).toBe("email://work-email-primary/msg-1");
    expect(rec.capturedAt).toBe(new Date("2026-04-01T00:00:00Z").toISOString());
  });

  it("handles empty API response", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("/messages?"),
          response: { resultSizeEstimate: 0 }, // no messages array
        },
      ]),
    );

    const source = new GmailConnectorSource(googleStore());
    const records = await source.list("email");
    expect(records).toEqual([]);
  });

  it("handles pagination with multiple message IDs", async () => {
    // First page returns msg-1 with a nextPageToken, second page returns msg-2
    let callCount = 0;
    mockFetch.mockImplementation((url: string | URL | Request) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : (url as Request).url;

      if (urlStr.includes("/messages?")) {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(
            jsonResponse({
              messages: [{ id: "msg-1", threadId: "thread-1" }],
              nextPageToken: "page2",
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            messages: [{ id: "msg-2", threadId: "thread-2" }],
          }),
        );
      }
      if (urlStr.includes("/messages/msg-1")) {
        return Promise.resolve(jsonResponse(gmailMessageResponse("msg-1")));
      }
      if (urlStr.includes("/messages/msg-2")) {
        return Promise.resolve(jsonResponse(gmailMessageResponse("msg-2")));
      }
      return Promise.resolve(jsonResponse({ error: "not found" }, 404));
    });

    const source = new GmailConnectorSource(googleStore());
    const records = await source.list("email", { limit: 5 });

    expect(records).toHaveLength(2);
    expect(records[0].id).toBe("msg-1");
    expect(records[1].id).toBe("msg-2");
  });
});

// ===========================================================================
// Slack Connector Source
// ===========================================================================

describe("SlackConnectorSource", () => {
  it("returns empty array for non-matching kind", async () => {
    const source = new SlackConnectorSource(slackStore());
    const result = await source.list("email");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns empty array when no credentials found", async () => {
    const emptyStore = new EnvConnectorCredentialStore();
    const source = new SlackConnectorSource(emptyStore);
    const result = await source.list("slack");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches and converts records correctly", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("conversations.list"),
          response: slackConversationsListResponse([
            { id: "C123", name: "general", is_member: true },
          ]),
        },
        {
          match: (url) => url.includes("conversations.history"),
          response: slackConversationsHistoryResponse([
            { type: "message", ts: "1712000000.000000", user: "U123", text: "Hello from Slack" },
          ]),
        },
      ]),
    );

    const source = new SlackConnectorSource(slackStore());
    const records = await source.list("slack", { limit: 10 });

    expect(records).toHaveLength(1);
    const rec = records[0];
    expect(rec.id).toBe("C123-1712000000.000000");
    expect(rec.kind).toBe("slack");
    expect(rec.accountId).toBe("work-slack-primary");
    expect(rec.title).toBe("#general");
    expect(rec.text).toBe("Hello from Slack");
    expect(rec.sourceRef).toBe("slack://work-slack-primary/C123/1712000000.000000");
    // Verify capturedAt is derived from the ts value
    const expectedDate = new Date(1712000000 * 1000).toISOString();
    expect(rec.capturedAt).toBe(expectedDate);
  });

  it("handles empty API response", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("conversations.list"),
          response: slackConversationsListResponse([]),
        },
      ]),
    );

    const source = new SlackConnectorSource(slackStore());
    const records = await source.list("slack");
    expect(records).toEqual([]);
  });

  it("handles pagination - fetches from multiple channels", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("conversations.list"),
          response: slackConversationsListResponse([
            { id: "C123", name: "general", is_member: true },
            { id: "C456", name: "random", is_member: true },
          ]),
        },
        {
          match: (url) => url.includes("conversations.history") && url.includes("channel=C123"),
          response: slackConversationsHistoryResponse([
            { type: "message", ts: "1712000001.000000", user: "U123", text: "Hello general" },
          ]),
        },
        {
          match: (url) => url.includes("conversations.history") && url.includes("channel=C456"),
          response: slackConversationsHistoryResponse([
            { type: "message", ts: "1712000002.000000", user: "U456", text: "Hello random" },
          ]),
        },
      ]),
    );

    const source = new SlackConnectorSource(slackStore());
    const records = await source.list("slack", { limit: 10 });

    expect(records).toHaveLength(2);
    expect(records[0].title).toBe("#general");
    expect(records[0].text).toBe("Hello general");
    expect(records[1].title).toBe("#random");
    expect(records[1].text).toBe("Hello random");
  });
});

// ===========================================================================
// Google Calendar Connector Source
// ===========================================================================

describe("GoogleCalendarConnectorSource", () => {
  it("returns empty array for non-matching kind", async () => {
    const source = new GoogleCalendarConnectorSource(calendarStore());
    const result = await source.list("email");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns empty array when no credentials found", async () => {
    const emptyStore = new EnvConnectorCredentialStore();
    const source = new GoogleCalendarConnectorSource(emptyStore);
    const result = await source.list("calendar");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches and converts records correctly", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("/calendars/primary/events"),
          response: calendarEventsResponse([calendarEventItem("evt-1")]),
        },
      ]),
    );

    const source = new GoogleCalendarConnectorSource(calendarStore());
    const records = await source.list("calendar", { limit: 10 });

    expect(records).toHaveLength(1);
    const rec = records[0];
    expect(rec.id).toBe("evt-1");
    expect(rec.kind).toBe("calendar");
    expect(rec.accountId).toBe("work-calendar-primary");
    expect(rec.title).toBe("Team Meeting");
    expect(rec.text).toContain("Time: 2026-04-01T10:00:00Z - 2026-04-01T11:00:00Z");
    expect(rec.text).toContain("Organizer: Organizer");
    expect(rec.capturedAt).toBe(new Date("2026-04-01T00:00:00Z").toISOString());
  });

  it("handles empty API response", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("/calendars/primary/events"),
          response: calendarEventsResponse([]),
        },
      ]),
    );

    const source = new GoogleCalendarConnectorSource(calendarStore());
    const records = await source.list("calendar");
    expect(records).toEqual([]);
  });

  it("handles pagination with nextPageToken", async () => {
    let callCount = 0;
    mockFetch.mockImplementation((url: string | URL | Request) => {
      const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : (url as Request).url;

      if (urlStr.includes("/calendars/primary/events")) {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(
            jsonResponse({
              items: [calendarEventItem("evt-1")],
              nextPageToken: "page2",
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            items: [calendarEventItem("evt-2")],
          }),
        );
      }
      return Promise.resolve(jsonResponse({ error: "not found" }, 404));
    });

    const source = new GoogleCalendarConnectorSource(calendarStore());
    const records = await source.list("calendar", { limit: 10 });

    expect(records).toHaveLength(2);
    expect(records[0].id).toBe("evt-1");
    expect(records[1].id).toBe("evt-2");
  });
});

// ===========================================================================
// LINE WORKS Connector Source
// ===========================================================================

describe("LineWorksConnectorSource", () => {
  it("returns empty array for non-matching kind", async () => {
    const source = new LineWorksConnectorSource(lineWorksStore());
    const result = await source.list("email");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns empty array when no credentials found", async () => {
    const emptyStore = new EnvConnectorCredentialStore();
    const source = new LineWorksConnectorSource(emptyStore);
    const result = await source.list("line_works");
    expect(result).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches and converts records correctly", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("auth.worksmobile.com"),
          response: lineWorksTokenResponse(),
        },
        {
          match: (url) => url.includes("/bots/channels?"),
          response: lineWorksChannelsResponse([
            { channelId: "ch-1", channelName: "General" },
          ]),
        },
        {
          match: (url) => url.includes("/bots/channels/ch-1/messages"),
          response: lineWorksMessagesResponse([
            lineWorksMessageItem("lw-msg-1", "ch-1"),
          ]),
        },
      ]),
    );

    const source = new LineWorksConnectorSource(lineWorksStore());
    const records = await source.list("line_works", { limit: 10 });

    expect(records).toHaveLength(1);
    const rec = records[0];
    expect(rec.id).toBe("lw-msg-1");
    expect(rec.kind).toBe("line_works");
    expect(rec.accountId).toBe("work-line-works-primary");
    expect(rec.title).toBe("General");
    expect(rec.text).toBe("Hello LINE WORKS");
    expect(rec.sourceRef).toBe("line_works://work-line-works-primary/ch-1/lw-msg-1");
    expect(rec.capturedAt).toBe(new Date("2026-04-01T00:00:00Z").toISOString());
  });

  it("handles empty API response", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("auth.worksmobile.com"),
          response: lineWorksTokenResponse(),
        },
        {
          match: (url) => url.includes("/bots/channels?"),
          response: lineWorksChannelsResponse([]),
        },
      ]),
    );

    const source = new LineWorksConnectorSource(lineWorksStore());
    const records = await source.list("line_works");
    expect(records).toEqual([]);
  });

  it("handles pagination - fetches from multiple channels", async () => {
    mockFetch.mockImplementation(
      routedFetch([
        {
          match: (url) => url.includes("auth.worksmobile.com"),
          response: lineWorksTokenResponse(),
        },
        {
          match: (url) => url.includes("/bots/channels?"),
          response: lineWorksChannelsResponse([
            { channelId: "ch-1", channelName: "General" },
            { channelId: "ch-2", channelName: "Support" },
          ]),
        },
        {
          match: (url) => url.includes("/bots/channels/ch-1/messages"),
          response: lineWorksMessagesResponse([
            lineWorksMessageItem("lw-msg-1", "ch-1"),
          ]),
        },
        {
          match: (url) => url.includes("/bots/channels/ch-2/messages"),
          response: lineWorksMessagesResponse([
            lineWorksMessageItem("lw-msg-2", "ch-2"),
          ]),
        },
      ]),
    );

    const source = new LineWorksConnectorSource(lineWorksStore());
    const records = await source.list("line_works", { limit: 10 });

    expect(records).toHaveLength(2);
    expect(records[0].title).toBe("General");
    expect(records[0].text).toBe("Hello LINE WORKS");
    expect(records[1].title).toBe("Support");
    expect(records[1].text).toBe("Hello LINE WORKS");
  });
});
