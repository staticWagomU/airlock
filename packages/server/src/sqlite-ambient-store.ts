import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  AmbientTask,
  Boundary,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import type BetterSqlite3 from "better-sqlite3";
import Database from "better-sqlite3";
import type { AmbientStore } from "./ambient-store.js";

export class SqliteAmbientStore implements AmbientStore {
  private readonly db: BetterSqlite3.Database;

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.createTables();
  }

  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ambient_tasks (
        id TEXT PRIMARY KEY,
        boundary TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ambient_short_term_memory (
        id TEXT PRIMARY KEY,
        boundary TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ambient_long_term_memory (
        id TEXT PRIMARY KEY,
        boundary TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  listTasks(boundary?: Boundary): AmbientTask[] {
    const stmt = boundary
      ? this.db.prepare(
          "SELECT payload FROM ambient_tasks WHERE boundary = ? ORDER BY updated_at DESC",
        )
      : this.db.prepare(
          "SELECT payload FROM ambient_tasks ORDER BY updated_at DESC",
        );
    const rows = (boundary ? stmt.all(boundary) : stmt.all()) as Array<{
      payload: string;
    }>;
    return rows.map((row) => JSON.parse(row.payload) as AmbientTask);
  }

  getTask(taskId: string): AmbientTask | undefined {
    const row = this.db
      .prepare("SELECT payload FROM ambient_tasks WHERE id = ?")
      .get(taskId) as { payload: string } | undefined;
    return row ? (JSON.parse(row.payload) as AmbientTask) : undefined;
  }

  saveTask(task: AmbientTask): void {
    this.db
      .prepare(
        `
          INSERT INTO ambient_tasks (id, boundary, payload, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            boundary = excluded.boundary,
            payload = excluded.payload,
            updated_at = excluded.updated_at
        `,
      )
      .run(task.id, task.boundary, JSON.stringify(task), task.audit.updatedAt);
  }

  deleteTask(taskId: string): void {
    this.db.prepare("DELETE FROM ambient_tasks WHERE id = ?").run(taskId);
  }

  listShortTermMemory(boundary?: Boundary): ShortTermMemoryEntry[] {
    this.db
      .prepare("DELETE FROM ambient_short_term_memory WHERE expires_at <= ?")
      .run(new Date().toISOString());

    const stmt = boundary
      ? this.db.prepare(
          "SELECT payload FROM ambient_short_term_memory WHERE boundary = ? ORDER BY updated_at DESC",
        )
      : this.db.prepare(
          "SELECT payload FROM ambient_short_term_memory ORDER BY updated_at DESC",
        );
    const rows = (boundary ? stmt.all(boundary) : stmt.all()) as Array<{
      payload: string;
    }>;
    return rows.map((row) => JSON.parse(row.payload) as ShortTermMemoryEntry);
  }

  saveShortTermMemory(entry: ShortTermMemoryEntry): void {
    this.db
      .prepare(
        `
          INSERT INTO ambient_short_term_memory (id, boundary, expires_at, payload, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            boundary = excluded.boundary,
            expires_at = excluded.expires_at,
            payload = excluded.payload,
            updated_at = excluded.updated_at
        `,
      )
      .run(
        entry.id,
        entry.boundary,
        entry.expiresAt,
        JSON.stringify(entry),
        entry.updatedAt,
      );
  }

  deleteShortTermMemory(entryId: string): void {
    this.db
      .prepare("DELETE FROM ambient_short_term_memory WHERE id = ?")
      .run(entryId);
  }

  listLongTermMemory(boundary?: Boundary): LongTermMemoryEntry[] {
    const stmt = boundary
      ? this.db.prepare(
          "SELECT payload FROM ambient_long_term_memory WHERE boundary = ? ORDER BY updated_at DESC",
        )
      : this.db.prepare(
          "SELECT payload FROM ambient_long_term_memory ORDER BY updated_at DESC",
        );
    const rows = (boundary ? stmt.all(boundary) : stmt.all()) as Array<{
      payload: string;
    }>;
    return rows.map((row) => JSON.parse(row.payload) as LongTermMemoryEntry);
  }

  saveLongTermMemory(entry: LongTermMemoryEntry): void {
    this.db
      .prepare(
        `
          INSERT INTO ambient_long_term_memory (id, boundary, payload, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            boundary = excluded.boundary,
            payload = excluded.payload,
            updated_at = excluded.updated_at
        `,
      )
      .run(entry.id, entry.boundary, JSON.stringify(entry), entry.updatedAt);
  }

  deleteLongTermMemory(entryId: string): void {
    this.db
      .prepare("DELETE FROM ambient_long_term_memory WHERE id = ?")
      .run(entryId);
  }

  close(): void {
    this.db.close();
  }
}

export function defaultAmbientStorePath(tasksDir: string): string {
  return join(tasksDir, "ambient-store.sqlite");
}

export function defaultAmbientStoreDir(tasksDir: string): string {
  return join(tasksDir, "ambient-store");
}
