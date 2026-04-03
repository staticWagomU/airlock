import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import type {
  ReadOnlyConnectorRecord,
  ReadOnlyConnectorSource,
} from "./mock-read-only-source.js";

export class FileReadOnlyConnectorSource implements ReadOnlyConnectorSource {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    const filePath = join(this.rootDir, `${kind}.json`);
    const raw = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as ReadOnlyConnectorRecord[];
    const filtered = parsed.filter(
      (record) =>
        record.kind === kind &&
        (options?.accountId ? record.accountId === options.accountId : true),
    );
    const limit = options?.limit ?? filtered.length;
    return filtered.slice(0, limit);
  }
}
