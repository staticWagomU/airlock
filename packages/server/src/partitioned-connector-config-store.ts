import { join } from "node:path";
import type { Boundary, ConnectorConfiguration } from "@symphony/shared";
import type { ConnectorConfigStore } from "./sqlite-connector-config-store.js";
import {
  defaultConnectorConfigStoreDir,
  SqliteConnectorConfigStore,
} from "./sqlite-connector-config-store.js";

const BOUNDARIES: Boundary[] = ["work", "private", "ambiguous"];

export class PartitionedConnectorConfigStore implements ConnectorConfigStore {
  private readonly stores: Record<Boundary, SqliteConnectorConfigStore>;

  constructor(storeDir: string) {
    this.stores = {
      work: new SqliteConnectorConfigStore(join(storeDir, "work.sqlite")),
      private: new SqliteConnectorConfigStore(join(storeDir, "private.sqlite")),
      ambiguous: new SqliteConnectorConfigStore(join(storeDir, "ambiguous.sqlite")),
    };
  }

  list(boundary?: Boundary): ConnectorConfiguration[] {
    if (boundary) {
      return this.stores[boundary].list(boundary);
    }
    return BOUNDARIES.flatMap((scope) => this.stores[scope].list(scope));
  }

  upsert(configuration: ConnectorConfiguration): ConnectorConfiguration {
    return this.stores[configuration.boundary].upsert(configuration);
  }

  replace(configurations: ConnectorConfiguration[]): ConnectorConfiguration[] {
    for (const boundary of BOUNDARIES) {
      const scoped = configurations.filter((entry) => entry.boundary === boundary);
      this.stores[boundary].replace(scoped);
    }
    return this.list();
  }

  close(): void {
    for (const boundary of BOUNDARIES) {
      this.stores[boundary].close();
    }
  }
}

export function defaultPartitionedConnectorConfigStoreDir(tasksDir: string): string {
  return defaultConnectorConfigStoreDir(tasksDir);
}
