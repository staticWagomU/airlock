import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Boundary, ConnectorConfiguration } from "@symphony/shared";
import {
  buildDefaultConnectorConfigurations,
  sanitizeConnectorConfiguration,
} from "@symphony/shared";
import type BetterSqlite3 from "better-sqlite3";
import Database from "better-sqlite3";

export interface ConnectorConfigStore {
  list(boundary?: Boundary): ConnectorConfiguration[];
  upsert(configuration: ConnectorConfiguration): ConnectorConfiguration;
  replace(configurations: ConnectorConfiguration[]): ConnectorConfiguration[];
}

export class SqliteConnectorConfigStore implements ConnectorConfigStore {
  private readonly db: BetterSqlite3.Database;

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.createTables();
    this.seedDefaultsIfEmpty();
  }

  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS connector_configurations (
        id TEXT PRIMARY KEY,
        boundary TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private seedDefaultsIfEmpty(): void {
    const count = this.db
      .prepare("SELECT COUNT(*) AS count FROM connector_configurations")
      .get() as { count: number };
    if (count.count > 0) return;

    for (const configuration of buildDefaultConnectorConfigurations()) {
      this.upsert(configuration);
    }
  }

  list(boundary?: Boundary): ConnectorConfiguration[] {
    const stmt = boundary
      ? this.db.prepare(
          "SELECT payload FROM connector_configurations WHERE boundary = ? ORDER BY updated_at DESC",
        )
      : this.db.prepare(
          "SELECT payload FROM connector_configurations ORDER BY updated_at DESC",
        );
    const rows = (boundary ? stmt.all(boundary) : stmt.all()) as Array<{
      payload: string;
    }>;
    return rows.map((row) => JSON.parse(row.payload) as ConnectorConfiguration);
  }

  upsert(configuration: ConnectorConfiguration): ConnectorConfiguration {
    const sanitized = sanitizeConnectorConfiguration(configuration);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `
          INSERT INTO connector_configurations (id, boundary, payload, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            boundary = excluded.boundary,
            payload = excluded.payload,
            updated_at = excluded.updated_at
        `,
      )
      .run(
        sanitized.id,
        sanitized.boundary,
        JSON.stringify(sanitized),
        now,
      );
    return sanitized;
  }

  replace(configurations: ConnectorConfiguration[]): ConnectorConfiguration[] {
    const sanitized = configurations.map(sanitizeConnectorConfiguration);
    const transaction = this.db.transaction((entries: ConnectorConfiguration[]) => {
      this.db.prepare("DELETE FROM connector_configurations").run();
      for (const entry of entries) {
        this.upsert(entry);
      }
    });
    transaction(sanitized);
    return this.list();
  }

  close(): void {
    this.db.close();
  }
}

export function defaultConnectorConfigStorePath(tasksDir: string): string {
  return join(tasksDir, "connector-config.sqlite");
}

export function defaultConnectorConfigStoreDir(tasksDir: string): string {
  return join(tasksDir, "connector-config");
}
