import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { MemoryEntry, MemoryFilter, MemoryStore } from "@symphony/shared";
import Database from "better-sqlite3";
import type BetterSqlite3 from "better-sqlite3";

/**
 * Default path for the Symphony SQLite database.
 */
const DEFAULT_DB_PATH = join(homedir(), ".symphony", "symphony.db");

/**
 * SQLite-backed implementation of MemoryStore.
 *
 * Uses better-sqlite3's synchronous API for simplicity and performance.
 * Also provides session tracking and metrics recording tables.
 */
export class SqliteMemoryStore implements MemoryStore {
  private db: BetterSqlite3.Database;

  constructor(dbPath: string = DEFAULT_DB_PATH) {
    // Ensure the directory exists
    mkdirSync(dirname(dbPath), { recursive: true });

    this.db = new Database(dbPath);

    // Enable WAL mode for better concurrent read performance
    this.db.pragma("journal_mode = WAL");

    this.createTables();
  }

  /**
   * Create all required tables if they don't already exist.
   */
  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memory (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        repo TEXT,
        tags TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        agent_type TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        token_input INTEGER DEFAULT 0,
        token_output INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );
    `);
  }

  // ---------------------------------------------------------------------------
  // MemoryStore interface
  // ---------------------------------------------------------------------------

  save(entry: MemoryEntry): void {
    const stmt = this.db.prepare(`
      INSERT INTO memory (key, value, repo, tags, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        repo = excluded.repo,
        tags = excluded.tags,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      entry.key,
      entry.value,
      entry.repo ?? null,
      entry.tags ? JSON.stringify(entry.tags) : null,
      entry.createdAt,
      entry.updatedAt,
    );
  }

  get(key: string): MemoryEntry | undefined {
    const stmt = this.db.prepare("SELECT * FROM memory WHERE key = ?");
    const row = stmt.get(key) as MemoryRow | undefined;

    if (!row) return undefined;
    return this.rowToEntry(row);
  }

  delete(key: string): boolean {
    const stmt = this.db.prepare("DELETE FROM memory WHERE key = ?");
    const result = stmt.run(key);
    return result.changes > 0;
  }

  list(filter?: MemoryFilter): MemoryEntry[] {
    const stmt = this.db.prepare("SELECT * FROM memory ORDER BY updated_at DESC");
    const rows = stmt.all() as MemoryRow[];

    let entries = rows.map((row) => this.rowToEntry(row));

    if (filter?.repo) {
      entries = entries.filter((e) => e.repo === filter.repo);
    }

    if (filter?.tags && filter.tags.length > 0) {
      entries = entries.filter((e) => {
        if (!e.tags) return false;
        return filter.tags!.every((tag: string) => e.tags!.includes(tag));
      });
    }

    return entries;
  }

  toMarkdown(filter?: MemoryFilter): string {
    const entries = this.list(filter);

    if (entries.length === 0) return "";

    return entries
      .map((entry) => {
        const parts = [`## ${entry.key}`, "", entry.value, ""];
        if (entry.repo) {
          parts.push(`- repo: ${entry.repo}`);
        }
        if (entry.tags && entry.tags.length > 0) {
          parts.push(`- tags: ${entry.tags.join(", ")}`);
        }
        parts.push(`- updated: ${new Date(entry.updatedAt).toISOString()}`);
        parts.push("", "---", "");
        return parts.join("\n");
      })
      .join("\n");
  }

  // ---------------------------------------------------------------------------
  // Session tracking
  // ---------------------------------------------------------------------------

  saveSession(session: {
    id: string;
    taskId: string;
    agentType: string;
    status: string;
    startedAt: number;
    tokenInput?: number;
    tokenOutput?: number;
  }): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO sessions (id, task_id, agent_type, status, started_at, token_input, token_output)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      session.id,
      session.taskId,
      session.agentType,
      session.status,
      session.startedAt,
      session.tokenInput ?? 0,
      session.tokenOutput ?? 0,
    );
  }

  updateSession(
    id: string,
    update: {
      status: string;
      endedAt?: number;
      tokenInput?: number;
      tokenOutput?: number;
    },
  ): void {
    const setClauses: string[] = ["status = ?"];
    const params: (string | number | null)[] = [update.status];

    if (update.endedAt !== undefined) {
      setClauses.push("ended_at = ?");
      params.push(update.endedAt);
    }

    if (update.tokenInput !== undefined) {
      setClauses.push("token_input = ?");
      params.push(update.tokenInput);
    }

    if (update.tokenOutput !== undefined) {
      setClauses.push("token_output = ?");
      params.push(update.tokenOutput);
    }

    params.push(id);

    const stmt = this.db.prepare(
      `UPDATE sessions SET ${setClauses.join(", ")} WHERE id = ?`,
    );
    stmt.run(...params);
  }

  // ---------------------------------------------------------------------------
  // Metrics recording
  // ---------------------------------------------------------------------------

  recordMetric(eventType: string, payload: unknown, timestamp?: number): void {
    const stmt = this.db.prepare(`
      INSERT INTO metrics (event_type, payload, timestamp)
      VALUES (?, ?, ?)
    `);

    stmt.run(
      eventType,
      JSON.stringify(payload),
      timestamp ?? Date.now(),
    );
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  close(): void {
    this.db.close();
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  private rowToEntry(row: MemoryRow): MemoryEntry {
    return {
      key: row.key,
      value: row.value,
      repo: row.repo ?? undefined,
      tags: row.tags ? (JSON.parse(row.tags) as string[]) : undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

/**
 * Shape of a row from the `memory` table.
 */
interface MemoryRow {
  key: string;
  value: string;
  repo: string | null;
  tags: string | null;
  created_at: number;
  updated_at: number;
}
