import type {
  ReadOnlyConnectorSource,
  ReadOnlyConnectorRecord,
} from "./types.js";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import type { ConnectorCredentialStore } from "./connector-auth.js";
import { getGoogleAccessToken } from "./google-auth.js";
import { fetchWithRetry, ConnectorFetchError } from "./connector-retry.js";
import { filterAndLimitRecords } from "./types.js";

const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

interface GmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  payload?: {
    headers?: Array<{ name: string; value: string }>;
    body?: { data?: string };
    parts?: Array<{ mimeType: string; body?: { data?: string } }>;
  };
  internalDate?: string;
}

interface GmailListResponse {
  messages?: Array<{ id: string; threadId: string }>;
  nextPageToken?: string;
  resultSizeEstimate?: number;
}

export class GmailConnectorSource implements ReadOnlyConnectorSource {
  constructor(private readonly credentialStore: ConnectorCredentialStore) {}

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    if (kind !== "email") {
      return [];
    }

    const accountId = options?.accountId ?? "work-email-primary";
    const cred = this.credentialStore.get(accountId);
    if (!cred || cred.kind !== "google") {
      return [];
    }

    const limit = options?.limit ?? 20;
    const accessToken = await getGoogleAccessToken(cred.credentials);

    // Step 1: List message IDs (with pagination)
    const messageIds = await this.listMessageIds(accessToken, limit);

    // Step 2: Fetch full message details (batch, limited concurrency)
    const records: ReadOnlyConnectorRecord[] = [];
    const batchSize = 5;
    for (let i = 0; i < messageIds.length; i += batchSize) {
      const batch = messageIds.slice(i, i + batchSize);
      const messages = await Promise.all(
        batch.map((msgId) => this.fetchMessage(accessToken, msgId)),
      );
      for (const msg of messages) {
        if (msg) {
          records.push(this.toRecord(msg, accountId));
        }
      }
    }

    return filterAndLimitRecords(records, kind, options);
  }

  private async listMessageIds(
    accessToken: string,
    maxResults: number,
  ): Promise<string[]> {
    const ids: string[] = [];
    let pageToken: string | undefined;

    while (ids.length < maxResults) {
      const params = new URLSearchParams({
        maxResults: String(Math.min(maxResults - ids.length, 100)),
        q: "is:inbox",
      });
      if (pageToken) {
        params.set("pageToken", pageToken);
      }

      const response = await fetchWithRetry(
        `${GMAIL_API_BASE}/messages?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );

      const data = (await response.json()) as GmailListResponse;
      if (data.messages) {
        for (const m of data.messages) {
          ids.push(m.id);
          if (ids.length >= maxResults) break;
        }
      }

      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }

    return ids;
  }

  private async fetchMessage(
    accessToken: string,
    messageId: string,
  ): Promise<GmailMessage | null> {
    try {
      const response = await fetchWithRetry(
        `${GMAIL_API_BASE}/messages/${messageId}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      return (await response.json()) as GmailMessage;
    } catch (error) {
      if (error instanceof ConnectorFetchError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  private toRecord(
    msg: GmailMessage,
    accountId: string,
  ): ReadOnlyConnectorRecord {
    const headers = msg.payload?.headers ?? [];
    const subject = headers.find(
      (h) => h.name.toLowerCase() === "subject",
    )?.value;
    const from = headers.find(
      (h) => h.name.toLowerCase() === "from",
    )?.value;
    const date = headers.find(
      (h) => h.name.toLowerCase() === "date",
    )?.value;

    const bodyText = this.extractBody(msg);
    const text = from ? `From: ${from}\n${bodyText}` : bodyText;

    return {
      id: msg.id,
      kind: "email",
      accountId,
      capturedAt: date
        ? new Date(date).toISOString()
        : msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString(),
      title: subject,
      text,
      sourceRef: `email://${accountId}/${msg.id}`,
    };
  }

  private extractBody(msg: GmailMessage): string {
    // Try to get plain text body
    if (msg.payload?.body?.data) {
      return this.decodeBase64Url(msg.payload.body.data);
    }

    // Try multipart
    const parts = msg.payload?.parts ?? [];
    const textPart = parts.find((p) => p.mimeType === "text/plain");
    if (textPart?.body?.data) {
      return this.decodeBase64Url(textPart.body.data);
    }

    // Fallback to snippet
    return msg.snippet ?? "";
  }

  private decodeBase64Url(encoded: string): string {
    try {
      const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
      return Buffer.from(base64, "base64").toString("utf-8");
    } catch {
      return "";
    }
  }
}
