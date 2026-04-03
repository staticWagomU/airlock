import {
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ConnectorConfiguration } from "@symphony/shared";
import {
  buildDefaultConnectorConfigurations,
  sanitizeConnectorConfiguration,
} from "@symphony/shared";

export interface LocalConnectorConfigurationStore {
  load(): ConnectorConfiguration[] | null;
  save(configurations: ConnectorConfiguration[]): void;
  replace(configurations: ConnectorConfiguration[]): ConnectorConfiguration[];
  upsert(configuration: ConnectorConfiguration): ConnectorConfiguration;
}

export class SqliteLocalConnectorConfigurationStore
  implements LocalConnectorConfigurationStore
{
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    mkdirSync(dirname(dbPath), { recursive: true });
    const db = this.open();
    this.createTables(db);
    db.close();
  }

  load(): ConnectorConfiguration[] | null {
    const db = this.open();
    try {
      const configurations = this.readJsonArray<ConnectorConfiguration>(
        db,
        "connector_configurations",
      );

      return Array.isArray(configurations) ? configurations : null;
    } catch {
      return null;
    } finally {
      db.close();
    }
  }

  save(configurations: ConnectorConfiguration[]): void {
    const db = this.open();
    try {
      this.writeJsonArray(
        db,
        "connector_configurations",
        configurations ?? [],
      );
    } finally {
      db.close();
    }
  }

  replace(configurations: ConnectorConfiguration[]): ConnectorConfiguration[] {
    const sanitized = configurations.map(sanitizeConnectorConfiguration);
    this.save(sanitized);
    return sanitized;
  }

  upsert(configuration: ConnectorConfiguration): ConnectorConfiguration {
    const sanitized = sanitizeConnectorConfiguration(configuration);
    const current = this.list();
    const existingIndex = current.findIndex(
      (entry) => entry.id === sanitized.id,
    );

    if (existingIndex === -1) {
      current.push(sanitized);
    } else {
      current[existingIndex] = sanitized;
    }

    this.save(current);
    return sanitized;
  }

  list(): ConnectorConfiguration[] {
    return this.load() ?? [];
  }

  private open(): DatabaseSync {
    return new DatabaseSync(this.dbPath);
  }

  private createTables(db: DatabaseSync): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS local_control_plane_store (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `);
  }

  private readJsonRow<T>(db: DatabaseSync, key: string): T | null {
    const row = db
      .prepare("SELECT value FROM local_control_plane_store WHERE key = ?")
      .get(key) as { value: string } | undefined;
    if (!row) return null;
    return JSON.parse(row.value) as T;
  }

  private readJsonArray<T>(db: DatabaseSync, key: string): T[] | null {
    return this.readJsonRow<T[]>(db, key);
  }

  private writeJsonRow(db: DatabaseSync, key: string, value: unknown): void {
    db.prepare(
      `
        INSERT INTO local_control_plane_store (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
    ).run(key, JSON.stringify(value));
  }

  private writeJsonArray(db: DatabaseSync, key: string, value: unknown[]): void {
    this.writeJsonRow(db, key, value);
  }
}

export class FileLocalConnectorConfigurationStore
  implements LocalConnectorConfigurationStore
{
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  load(): ConnectorConfiguration[] | null {
    try {
      const configurations = this.readJson<ConnectorConfiguration[]>(
        "connector-configurations.json",
      );
      return Array.isArray(configurations) ? configurations : null;
    } catch {
      return null;
    }
  }

  save(configurations: ConnectorConfiguration[]): void {
    mkdirSync(this.rootDir, { recursive: true });
    this.writeJson("connector-configurations.json", configurations ?? []);
  }

  replace(configurations: ConnectorConfiguration[]): ConnectorConfiguration[] {
    const sanitized = configurations.map(sanitizeConnectorConfiguration);
    this.save(sanitized);
    return sanitized;
  }

  upsert(configuration: ConnectorConfiguration): ConnectorConfiguration {
    const sanitized = sanitizeConnectorConfiguration(configuration);
    const current = this.list();
    const existingIndex = current.findIndex(
      (entry) => entry.id === sanitized.id,
    );

    if (existingIndex === -1) {
      current.push(sanitized);
    } else {
      current[existingIndex] = sanitized;
    }

    this.save(current);
    return sanitized;
  }

  list(): ConnectorConfiguration[] {
    return this.load() ?? [];
  }

  private readJson<T>(name: string): T | null {
    const filePath = join(this.rootDir, name);
    if (!existsSync(filePath)) {
      return null;
    }
    return JSON.parse(readFileSync(filePath, "utf-8")) as T;
  }

  private deleteFile(name: string): void {
    const filePath = join(this.rootDir, name);
    if (existsSync(filePath)) {
      unlinkSync(filePath);
    }
  }

  private writeJson(name: string, value: unknown): void {
    const filePath = join(this.rootDir, name);
    writeFileSync(filePath, JSON.stringify(value, null, 2));
  }
}

export function buildDefaultLocalConnectorConfigurations(): ConnectorConfiguration[] {
  return buildDefaultConnectorConfigurations();
}
