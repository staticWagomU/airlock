import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import {
  filterAndLimitRecords,
  type ReadOnlyConnectorRecord,
  type ReadOnlyConnectorSource,
} from "./types.js";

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
    return filterAndLimitRecords(parsed, kind, options);
  }
}
