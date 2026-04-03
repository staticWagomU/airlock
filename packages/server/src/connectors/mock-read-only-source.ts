import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import {
  filterAndLimitRecords,
  type ReadOnlyConnectorRecord,
  type ReadOnlyConnectorSource,
} from "./types.js";

export type { ReadOnlyConnectorSource, ReadOnlyConnectorRecord } from "./types.js";
export { inferBoundaryHintFromAccountId } from "./types.js";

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
    return filterAndLimitRecords(this.records, kind, options);
  }
}
