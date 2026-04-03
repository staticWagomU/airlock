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

export function inferBoundaryHintFromAccountId(accountId?: string): Boundary | undefined {
  if (!accountId) return undefined;
  const normalized = accountId.toLowerCase();
  if (normalized.includes("work")) return "work";
  if (normalized.includes("private") || normalized.includes("personal")) {
    return "private";
  }
  return undefined;
}

export function filterAndLimitRecords(
  records: ReadOnlyConnectorRecord[],
  kind: ReadOnlyConnectorKind,
  options?: { accountId?: string; limit?: number },
): ReadOnlyConnectorRecord[] {
  const filtered = records.filter(
    (record) =>
      record.kind === kind &&
      (options?.accountId ? record.accountId === options.accountId : true),
  );
  const limit = options?.limit ?? filtered.length;
  return filtered.slice(0, limit);
}
