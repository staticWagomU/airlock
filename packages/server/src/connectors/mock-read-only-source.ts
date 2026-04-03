import type { Boundary } from "@symphony/shared";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";

export interface ReadOnlyConnectorRecord {
  id: string;
  kind: ReadOnlyConnectorKind;
  accountId: string;
  capturedAt: string;
  text: string;
  title?: string;
  sourceRef?: string;
}

export interface ReadOnlyConnectorSource {
  list(kind: ReadOnlyConnectorKind, options?: {
    accountId?: string;
    limit?: number;
  }): Promise<ReadOnlyConnectorRecord[]>;
}

const DEFAULT_RECORDS: ReadOnlyConnectorRecord[] = [
  {
    id: "email-1",
    kind: "email",
    accountId: "work-email-primary",
    capturedAt: "2026-04-03T00:00:00Z",
    title: "Review release mail",
    text: "Review release mail and summarize response points",
    sourceRef: "email://work-email-primary/message-1",
  },
  {
    id: "slack-1",
    kind: "slack",
    accountId: "work-slack-primary",
    capturedAt: "2026-04-03T00:00:00Z",
    title: "Reply to deployment thread",
    text: "Reply draft needed for deployment thread",
    sourceRef: "slack://work-slack-primary/thread-1",
  },
  {
    id: "calendar-1",
    kind: "calendar",
    accountId: "private-calendar-primary",
    capturedAt: "2026-04-03T00:00:00Z",
    title: "Weekend planning",
    text: "Review weekend calendar and prepare checklist",
    sourceRef: "calendar://private-calendar-primary/event-1",
  },
  {
    id: "line-works-1",
    kind: "line_works",
    accountId: "work-line-works-primary",
    capturedAt: "2026-04-03T00:00:00Z",
    title: "LINE WORKS follow-up",
    text: "Need a draft response for LINE WORKS follow-up",
    sourceRef: "line-works://work-line-works-primary/chat-1",
  },
];

export class MockReadOnlyConnectorSource implements ReadOnlyConnectorSource {
  private readonly records: ReadOnlyConnectorRecord[];

  constructor(records: ReadOnlyConnectorRecord[] = DEFAULT_RECORDS) {
    this.records = records;
  }

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    const filtered = this.records.filter(
      (record) =>
        record.kind === kind &&
        (options?.accountId ? record.accountId === options.accountId : true),
    );
    const limit = options?.limit ?? filtered.length;
    return filtered.slice(0, limit);
  }
}

export function inferBoundaryHintFromAccountId(accountId?: string): Boundary | undefined {
  if (!accountId) return undefined;
  const normalized = accountId.toLowerCase();
  if (normalized.includes("work")) return "work";
  if (normalized.includes("private") || normalized.includes("personal")) {
    return "private";
  }
  return undefined;
}
