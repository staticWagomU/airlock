import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type Boundary,
  type Run,
  type RunStore,
  runSchema,
  TERMINAL_RUN_STATES,
} from "@airlock/shared";
import type BetterSqlite3 from "better-sqlite3";
import Database from "better-sqlite3";

export class SqliteRunStore implements RunStore {
  private readonly db: BetterSqlite3.Database;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.createTables();
  }

  create(boundary: Boundary, run: Run): void {
    const parsed = runSchema.parse(run);
    this.db
      .prepare(
        `
          INSERT INTO ambient_runs (boundary, run_id, task_id, state, payload, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        boundary,
        parsed.runId,
        parsed.taskId,
        parsed.state,
        JSON.stringify(parsed),
        parsed.updatedAt,
      );
  }

  update(boundary: Boundary, run: Run): void {
    const parsed = runSchema.parse(run);
    const result = this.db
      .prepare(
        `
          UPDATE ambient_runs
          SET task_id = ?, state = ?, payload = ?, updated_at = ?
          WHERE boundary = ? AND run_id = ?
        `,
      )
      .run(
        parsed.taskId,
        parsed.state,
        JSON.stringify(parsed),
        parsed.updatedAt,
        boundary,
        parsed.runId,
      );
    assertChanged(result.changes, boundary, parsed.runId);
  }

  get(boundary: Boundary, runId: string): Run | undefined {
    const row = this.db
      .prepare(
        "SELECT payload FROM ambient_runs WHERE boundary = ? AND run_id = ?",
      )
      .get(boundary, runId) as { payload: string } | undefined;
    return row ? runSchema.parse(JSON.parse(row.payload)) : undefined;
  }

  listByTask(boundary: Boundary, taskId: string): Run[] {
    const rows = this.db
      .prepare(
        `
          SELECT payload FROM ambient_runs
          WHERE boundary = ? AND task_id = ?
          ORDER BY updated_at DESC, run_id DESC
        `,
      )
      .all(boundary, taskId) as Array<{ payload: string }>;
    return rows.map((row) => runSchema.parse(JSON.parse(row.payload)));
  }

  listActive(boundary: Boundary): Run[] {
    const rows = this.db
      .prepare(
        `
          SELECT payload FROM ambient_runs
          WHERE boundary = ?
            AND state NOT IN (${TERMINAL_RUN_STATES.map(() => "?").join(", ")})
          ORDER BY updated_at DESC, run_id DESC
        `,
      )
      .all(boundary, ...TERMINAL_RUN_STATES) as Array<{ payload: string }>;
    return rows.map((row) => runSchema.parse(JSON.parse(row.payload)));
  }

  updateHeartbeat(
    boundary: Boundary,
    runId: string,
    lastHeartbeatAt: string,
  ): void {
    this.patchRun(boundary, runId, (run) => ({
      ...run,
      lastHeartbeatAt,
      updatedAt: lastHeartbeatAt,
    }));
  }

  updateExecutorRunHandle(
    boundary: Boundary,
    runId: string,
    executorRunHandle: string,
  ): void {
    this.patchRun(boundary, runId, (run) => ({
      ...run,
      executorRunHandle,
      updatedAt: new Date().toISOString(),
    }));
  }

  updateFailureReason(
    boundary: Boundary,
    runId: string,
    lastFailureReason: string,
  ): void {
    this.patchRun(boundary, runId, (run) => ({
      ...run,
      lastFailureReason,
      updatedAt: new Date().toISOString(),
    }));
  }

  close(): void {
    this.db.close();
  }

  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ambient_runs (
        boundary TEXT NOT NULL,
        run_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        state TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (boundary, run_id)
      );

      CREATE INDEX IF NOT EXISTS idx_ambient_runs_task
        ON ambient_runs (boundary, task_id, updated_at);

      CREATE INDEX IF NOT EXISTS idx_ambient_runs_active
        ON ambient_runs (boundary, state, updated_at);
    `);
  }

  private patchRun(
    boundary: Boundary,
    runId: string,
    patch: (run: Run) => Run,
  ): void {
    const current = this.get(boundary, runId);
    if (!current) {
      throw new Error(`run not found: boundary=${boundary} run=${runId}`);
    }
    this.update(boundary, patch(current));
  }
}

function assertChanged(
  changes: number,
  boundary: Boundary,
  runId: string,
): void {
  if (changes === 0) {
    throw new Error(`run not found: boundary=${boundary} run=${runId}`);
  }
}

export function defaultRunStorePath(tasksDir: string): string {
  return join(tasksDir, "run-store.sqlite");
}
