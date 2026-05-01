import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type Boundary,
  type ProgressEvent,
  type ProgressEventStore,
  progressEventSchema,
} from "@airlock/shared";
import type BetterSqlite3 from "better-sqlite3";
import Database from "better-sqlite3";

export class SqliteProgressEventStore implements ProgressEventStore {
  private readonly db: BetterSqlite3.Database;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.createTables();
  }

  append(boundary: Boundary, event: ProgressEvent): void {
    const parsed = progressEventSchema.parse(event);
    this.db
      .prepare(
        `
          INSERT INTO ambient_progress_events
            (boundary, run_id, task_id, emitted_at, event_type, payload)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        boundary,
        parsed.runId,
        parsed.taskId,
        parsed.emittedAt,
        parsed.type,
        JSON.stringify(parsed),
      );
  }

  listByRun(boundary: Boundary, runId: string): ProgressEvent[] {
    return this.list(
      `
        SELECT payload FROM ambient_progress_events
        WHERE boundary = ? AND run_id = ?
        ORDER BY emitted_at ASC, id ASC
      `,
      [boundary, runId],
    );
  }

  listByTask(boundary: Boundary, taskId: string): ProgressEvent[] {
    return this.list(
      `
        SELECT payload FROM ambient_progress_events
        WHERE boundary = ? AND task_id = ?
        ORDER BY emitted_at ASC, id ASC
      `,
      [boundary, taskId],
    );
  }

  listSince(boundary: Boundary, emittedAt: string): ProgressEvent[] {
    return this.list(
      `
        SELECT payload FROM ambient_progress_events
        WHERE boundary = ? AND emitted_at >= ?
        ORDER BY emitted_at ASC, id ASC
      `,
      [boundary, emittedAt],
    );
  }

  close(): void {
    this.db.close();
  }

  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ambient_progress_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        boundary TEXT NOT NULL,
        run_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        emitted_at TEXT NOT NULL,
        event_type TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ambient_progress_events_run
        ON ambient_progress_events (boundary, run_id, emitted_at, id);

      CREATE INDEX IF NOT EXISTS idx_ambient_progress_events_task
        ON ambient_progress_events (boundary, task_id, emitted_at, id);

      CREATE INDEX IF NOT EXISTS idx_ambient_progress_events_emitted_at
        ON ambient_progress_events (boundary, emitted_at, id);
    `);
  }

  private list(sql: string, params: unknown[]): ProgressEvent[] {
    const rows = this.db.prepare(sql).all(...params) as Array<{
      payload: string;
    }>;
    return rows.map((row) =>
      progressEventSchema.parse(JSON.parse(row.payload)),
    );
  }
}

export function defaultProgressEventStorePath(tasksDir: string): string {
  return join(tasksDir, "progress-events.sqlite");
}
