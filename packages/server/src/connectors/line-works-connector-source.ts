import { createSign } from "node:crypto";
import type {
  ReadOnlyConnectorSource,
  ReadOnlyConnectorRecord,
} from "./types.js";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import type { ConnectorCredentialStore } from "./connector-auth.js";
import type { LineWorksCredentials } from "./connector-auth.js";
import { fetchWithRetry } from "./connector-retry.js";
import { filterAndLimitRecords } from "./types.js";

const LINE_WORKS_API_BASE = "https://www.worksapis.com/v1.0";
const DEFAULT_TOKEN_ENDPOINT =
  "https://auth.worksmobile.com/oauth2/v2.0/token";

// JWT helper (no external deps - uses node:crypto)
function createJwt(credentials: LineWorksCredentials): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: credentials.clientId,
    sub: credentials.serviceAccountId,
    iat: now,
    exp: now + 3600,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const sign = createSign("RSA-SHA256");
  sign.update(signingInput);
  const signature = sign.sign(credentials.privateKey, "base64url");

  return `${signingInput}.${signature}`;
}

function base64UrlEncode(data: string): string {
  return Buffer.from(data).toString("base64url");
}

// Token cache (per-instance)
interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

interface LineWorksChannel {
  channelId: string;
  channelName?: string;
}

interface LineWorksMessage {
  messageId: string;
  channelId: string;
  content: {
    type: string;
    text?: string;
  };
  createdTime: string;
  userId?: string;
}

interface LineWorksChannelListResponse {
  channels?: LineWorksChannel[];
  responseMetaData?: { next?: string };
}

interface LineWorksMessageListResponse {
  messages?: LineWorksMessage[];
  responseMetaData?: { next?: string };
}

export class LineWorksConnectorSource implements ReadOnlyConnectorSource {
  private tokenCache: CachedToken | null = null;

  constructor(private readonly credentialStore: ConnectorCredentialStore) {}

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    if (kind !== "line_works") {
      return [];
    }

    const accountId = options?.accountId ?? "work-line-works-primary";
    const cred = this.credentialStore.get(accountId);
    if (!cred || cred.kind !== "line_works") {
      return [];
    }

    const limit = options?.limit ?? 20;
    const accessToken = await this.getAccessToken(cred.credentials);

    // Step 1: List channels (bot's channels)
    const channels = await this.listChannels(accessToken);

    // Step 2: Fetch recent messages from each channel
    const records: ReadOnlyConnectorRecord[] = [];
    const perChannelLimit = Math.max(
      Math.ceil(limit / Math.max(channels.length, 1)),
      5,
    );

    for (const channel of channels) {
      if (records.length >= limit) break;

      const messages = await this.fetchChannelMessages(
        accessToken,
        channel.channelId,
        perChannelLimit,
      );
      for (const msg of messages) {
        if (records.length >= limit) break;
        if (msg.content.type === "text" && msg.content.text) {
          records.push(this.toRecord(msg, channel, accountId));
        }
      }
    }

    return filterAndLimitRecords(records, kind, options);
  }

  private async getAccessToken(
    credentials: LineWorksCredentials,
  ): Promise<string> {
    // Return cached token if still valid (with 5 min buffer)
    if (
      this.tokenCache &&
      this.tokenCache.expiresAt > Date.now() + 5 * 60 * 1000
    ) {
      return this.tokenCache.accessToken;
    }

    const jwt = createJwt(credentials);
    const tokenEndpoint =
      credentials.tokenEndpoint ?? DEFAULT_TOKEN_ENDPOINT;

    const body = new URLSearchParams({
      assertion: jwt,
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      scope: "bot,bot.message",
    });

    const response = await fetchWithRetry(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    const data = (await response.json()) as {
      access_token: string;
      expires_in?: number;
    };

    this.tokenCache = {
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    };

    return data.access_token;
  }

  private async listChannels(
    accessToken: string,
  ): Promise<LineWorksChannel[]> {
    const channels: LineWorksChannel[] = [];
    let cursor: string | undefined;

    for (let page = 0; page < 3; page++) {
      const params = new URLSearchParams({ limit: "100" });
      if (cursor) {
        params.set("cursor", cursor);
      }

      const response = await fetchWithRetry(
        `${LINE_WORKS_API_BASE}/bots/channels?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );

      const data =
        (await response.json()) as LineWorksChannelListResponse;
      if (data.channels) {
        channels.push(...data.channels);
      }

      cursor = data.responseMetaData?.next;
      if (!cursor) break;
    }

    return channels;
  }

  private async fetchChannelMessages(
    accessToken: string,
    channelId: string,
    limit: number,
  ): Promise<LineWorksMessage[]> {
    const params = new URLSearchParams({
      limit: String(Math.min(limit, 100)),
    });

    const response = await fetchWithRetry(
      `${LINE_WORKS_API_BASE}/bots/channels/${channelId}/messages?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const data =
      (await response.json()) as LineWorksMessageListResponse;
    return data.messages ?? [];
  }

  private toRecord(
    msg: LineWorksMessage,
    channel: LineWorksChannel,
    accountId: string,
  ): ReadOnlyConnectorRecord {
    return {
      id: msg.messageId,
      kind: "line_works",
      accountId,
      capturedAt: new Date(msg.createdTime).toISOString(),
      title: channel.channelName ?? `Channel ${channel.channelId}`,
      text: msg.content.text ?? "",
      sourceRef: `line_works://${accountId}/${channel.channelId}/${msg.messageId}`,
    };
  }
}
