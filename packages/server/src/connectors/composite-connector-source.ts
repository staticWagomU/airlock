import type {
  ReadOnlyConnectorSource,
  ReadOnlyConnectorRecord,
} from "./types.js";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";

export class CompositeConnectorSource implements ReadOnlyConnectorSource {
  private readonly sources = new Map<
    ReadOnlyConnectorKind,
    ReadOnlyConnectorSource
  >();
  private readonly fallback?: ReadOnlyConnectorSource;

  constructor(options?: { fallback?: ReadOnlyConnectorSource }) {
    this.fallback = options?.fallback;
  }

  register(
    kind: ReadOnlyConnectorKind,
    source: ReadOnlyConnectorSource,
  ): void {
    this.sources.set(kind, source);
  }

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    const source = this.sources.get(kind);
    if (source) {
      return source.list(kind, options);
    }
    if (this.fallback) {
      return this.fallback.list(kind, options);
    }
    return [];
  }

  has(kind: ReadOnlyConnectorKind): boolean {
    return this.sources.has(kind);
  }
}
