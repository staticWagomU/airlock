import type { ReadOnlyConnectorSource, ReadOnlyConnectorRecord } from "./types.js";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import type { ConnectorCredentialStore } from "./connector-auth.js";
import { fetchWithRetry } from "./connector-retry.js";
import { filterAndLimitRecords } from "./types.js";

const SLACK_API_BASE = "https://slack.com/api";

interface SlackMessage {
  type: string;
  ts: string;
  user?: string;
  text: string;
  thread_ts?: string;
}

interface SlackChannel {
  id: string;
  name: string;
  is_member: boolean;
}

interface SlackConversationsListResponse {
  ok: boolean;
  channels?: SlackChannel[];
  response_metadata?: { next_cursor?: string };
  error?: string;
}

interface SlackConversationsHistoryResponse {
  ok: boolean;
  messages?: SlackMessage[];
  has_more?: boolean;
  response_metadata?: { next_cursor?: string };
  error?: string;
}

export class SlackConnectorSource implements ReadOnlyConnectorSource {
  constructor(private readonly credentialStore: ConnectorCredentialStore) {}

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    if (kind !== "slack") {
      return [];
    }

    const accountId = options?.accountId ?? "work-slack-primary";
    const cred = this.credentialStore.get(accountId);
    if (!cred || cred.kind !== "slack") {
      return [];
    }

    const limit = options?.limit ?? 20;
    const token = cred.credentials.botToken;

    // Step 1: Get channels the bot is a member of
    const channels = await this.listChannels(token);

    // Step 2: Fetch recent messages from each channel
    const records: ReadOnlyConnectorRecord[] = [];
    const perChannelLimit = Math.max(Math.ceil(limit / Math.max(channels.length, 1)), 5);

    for (const channel of channels) {
      if (records.length >= limit) break;

      const messages = await this.fetchChannelHistory(token, channel.id, perChannelLimit);
      for (const msg of messages) {
        if (records.length >= limit) break;
        records.push(this.toRecord(msg, channel, accountId));
      }
    }

    return filterAndLimitRecords(records, kind, options);
  }

  private async listChannels(token: string): Promise<SlackChannel[]> {
    const channels: SlackChannel[] = [];
    let cursor: string | undefined;

    // Fetch up to 200 channels (2 pages)
    for (let page = 0; page < 2; page++) {
      const params = new URLSearchParams({
        types: "public_channel,private_channel",
        exclude_archived: "true",
        limit: "100",
      });
      if (cursor) {
        params.set("cursor", cursor);
      }

      const response = await fetchWithRetry(
        `${SLACK_API_BASE}/conversations.list?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      const data = (await response.json()) as SlackConversationsListResponse;
      this.assertSlackOk(data);

      if (data.channels) {
        channels.push(...data.channels.filter((ch) => ch.is_member));
      }

      cursor = data.response_metadata?.next_cursor;
      if (!cursor) break;
    }

    return channels;
  }

  private async fetchChannelHistory(
    token: string,
    channelId: string,
    limit: number,
  ): Promise<SlackMessage[]> {
    const params = new URLSearchParams({
      channel: channelId,
      limit: String(Math.min(limit, 100)),
    });

    const response = await fetchWithRetry(
      `${SLACK_API_BASE}/conversations.history?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    const data = (await response.json()) as SlackConversationsHistoryResponse;
    this.assertSlackOk(data);

    return (data.messages ?? []).filter((m) => m.type === "message");
  }

  private toRecord(
    msg: SlackMessage,
    channel: SlackChannel,
    accountId: string,
  ): ReadOnlyConnectorRecord {
    const timestamp = Number.parseFloat(msg.ts);
    const capturedAt = Number.isFinite(timestamp)
      ? new Date(timestamp * 1000).toISOString()
      : new Date().toISOString();

    return {
      id: `${channel.id}-${msg.ts}`,
      kind: "slack",
      accountId,
      capturedAt,
      title: `#${channel.name}`,
      text: msg.text,
      sourceRef: `slack://${accountId}/${channel.id}/${msg.ts}`,
    };
  }

  private assertSlackOk(data: { ok: boolean; error?: string }): void {
    if (!data.ok) {
      throw new Error(`Slack API error: ${data.error ?? "unknown"}`);
    }
  }
}
