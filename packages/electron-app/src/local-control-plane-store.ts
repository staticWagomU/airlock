import {
  existsSync,
  mkdirSync,
  unlinkSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  type AmbientTask,
  type Boundary,
  type ConnectorConfiguration,
  type LongTermMemoryEntry,
  normalizeAmbientTask,
  type ShortTermMemoryEntry,
} from "@airlock/shared";

const AMBIENT_TASK_BOUNDARIES: Boundary[] = ["work", "private", "ambiguous"];

export interface LocalControlPlaneStoreState {
  selectedBoundary: Boundary;
  ambientTasks: AmbientTask[];
  connectorConfigurations: ConnectorConfiguration[];
  shortTermMemoryEntries: ShortTermMemoryEntry[];
  longTermMemoryEntries: LongTermMemoryEntry[];
  updatedAt: string;
}

export interface LocalControlPlaneStore {
  load(): LocalControlPlaneStoreState | null;
  save(state: LocalControlPlaneStoreState): void;
}

export class SqliteLocalControlPlaneStore implements LocalControlPlaneStore {
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    mkdirSync(dirname(dbPath), { recursive: true });
    const db = this.open();
    this.createTables(db);
    db.close();
  }

  load(): LocalControlPlaneStoreState | null {
    const db = this.open();
    try {
      const metadata = this.readJsonRow<{
        selectedBoundary?: Boundary;
        updatedAt?: string;
      }>(db, "metadata");
      const ambientTasks = this.readAmbientTasks(db);
      const connectorConfigurations = this.readConnectorConfigurations(db);
      const shortTermMemoryEntries = this.readJsonArray<ShortTermMemoryEntry>(
        db,
        "short_term_memory",
      );
      const longTermMemoryEntries = this.readJsonArray<LongTermMemoryEntry>(
        db,
        "long_term_memory",
      );

      if (
        metadata == null &&
        ambientTasks == null &&
        connectorConfigurations == null &&
        shortTermMemoryEntries == null &&
        longTermMemoryEntries == null
      ) {
        return null;
      }

      return {
        selectedBoundary: metadata?.selectedBoundary ?? "work",
        ambientTasks: Array.isArray(ambientTasks) ? ambientTasks : [],
        connectorConfigurations: Array.isArray(connectorConfigurations)
          ? connectorConfigurations
          : [],
        shortTermMemoryEntries: Array.isArray(shortTermMemoryEntries)
          ? shortTermMemoryEntries
          : [],
        longTermMemoryEntries: Array.isArray(longTermMemoryEntries)
          ? longTermMemoryEntries
          : [],
        updatedAt:
          typeof metadata?.updatedAt === "string"
            ? metadata.updatedAt
            : new Date().toISOString(),
      };
    } catch {
      return null;
    } finally {
      db.close();
    }
  }

  save(state: LocalControlPlaneStoreState): void {
    const db = this.open();
    try {
      this.writeJsonRow(db, "metadata", {
        selectedBoundary: state.selectedBoundary,
        updatedAt: state.updatedAt,
      });
      this.writeAmbientTasks(db, state.ambientTasks ?? []);
      this.writeConnectorConfigurations(state.connectorConfigurations ?? [], db);
      this.writeJsonArray(
        db,
        "short_term_memory",
        state.shortTermMemoryEntries ?? [],
      );
      this.writeJsonArray(
        db,
        "long_term_memory",
        state.longTermMemoryEntries ?? [],
      );
    } finally {
      db.close();
    }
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

  private readAmbientTasks(db: DatabaseSync): AmbientTask[] | null {
    const partitionedTasks = AMBIENT_TASK_BOUNDARIES.map((boundary) =>
      this.readJsonArray<AmbientTask>(db, this.ambientTaskKey(boundary)),
    );

    if (partitionedTasks.some((tasks) => tasks !== null)) {
      return partitionedTasks.flatMap((tasks) =>
        (tasks ?? []).map(normalizeAmbientTask),
      );
    }

    const legacy = this.readJsonArray<AmbientTask>(db, "ambient_tasks");
    return legacy ? legacy.map(normalizeAmbientTask) : null;
  }

  private readConnectorConfigurations(
    db: DatabaseSync,
  ): ConnectorConfiguration[] | null {
    const partitionedConfigurations = AMBIENT_TASK_BOUNDARIES.map((boundary) =>
      this.readJsonArray<ConnectorConfiguration>(
        db,
        this.connectorConfigurationKey(boundary),
      ),
    );

    if (
      partitionedConfigurations.some((configurations) => configurations !== null)
    ) {
      return partitionedConfigurations.flatMap(
        (configurations) => configurations ?? [],
      );
    }

    return this.readJsonArray<ConnectorConfiguration>(
      db,
      "connector_configurations",
    );
  }

  private writeAmbientTasks(db: DatabaseSync, tasks: AmbientTask[]): void {
    db.prepare("DELETE FROM local_control_plane_store WHERE key = ?").run(
      "ambient_tasks",
    );

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      db.prepare("DELETE FROM local_control_plane_store WHERE key = ?").run(
        this.ambientTaskKey(boundary),
      );
    }

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      const partitionedTasks = tasks.filter(
        (task) => task.boundary === boundary,
      );
      if (partitionedTasks.length > 0) {
        this.writeJsonArray(db, this.ambientTaskKey(boundary), partitionedTasks);
      }
    }
  }

  private writeConnectorConfigurations(
    configurations: ConnectorConfiguration[],
    db: DatabaseSync,
  ): void {
    db.prepare("DELETE FROM local_control_plane_store WHERE key = ?").run(
      "connector_configurations",
    );

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      db.prepare("DELETE FROM local_control_plane_store WHERE key = ?").run(
        this.connectorConfigurationKey(boundary),
      );
    }

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      const partitionedConfigurations = configurations.filter(
        (configuration) => configuration.boundary === boundary,
      );
      if (partitionedConfigurations.length > 0) {
        this.writeJsonArray(
          db,
          this.connectorConfigurationKey(boundary),
          partitionedConfigurations,
        );
      }
    }
  }

  private ambientTaskKey(boundary: Boundary): string {
    return `ambient_tasks_${boundary}`;
  }

  private connectorConfigurationKey(boundary: Boundary): string {
    return `connector_configurations_${boundary}`;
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

export class FileLocalControlPlaneStore implements LocalControlPlaneStore {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  load(): LocalControlPlaneStoreState | null {
    try {
      const metadata = this.readJson<Partial<LocalControlPlaneStoreState>>(
        "metadata.json",
      );
      const ambientTasks = this.readAmbientTasks();
      const connectorConfigurations = this.readConnectorConfigurations();
      const shortTermMemoryEntries = this.readJson<ShortTermMemoryEntry[]>(
        "short-term-memory.json",
      );
      const longTermMemoryEntries = this.readJson<LongTermMemoryEntry[]>(
        "long-term-memory.json",
      );

      if (
        metadata == null &&
        ambientTasks == null &&
        connectorConfigurations == null &&
        shortTermMemoryEntries == null &&
        longTermMemoryEntries == null
      ) {
        return null;
      }

      return {
        selectedBoundary: metadata?.selectedBoundary ?? "work",
        ambientTasks: Array.isArray(ambientTasks) ? ambientTasks : [],
        connectorConfigurations: Array.isArray(connectorConfigurations)
          ? connectorConfigurations
          : [],
        shortTermMemoryEntries: Array.isArray(shortTermMemoryEntries)
          ? shortTermMemoryEntries
          : [],
        longTermMemoryEntries: Array.isArray(longTermMemoryEntries)
          ? longTermMemoryEntries
          : [],
        updatedAt:
          typeof metadata?.updatedAt === "string"
            ? metadata.updatedAt
            : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  save(state: LocalControlPlaneStoreState): void {
    mkdirSync(this.rootDir, { recursive: true });
    this.writeJson("metadata.json", {
      selectedBoundary: state.selectedBoundary,
      updatedAt: state.updatedAt,
    });
    this.writeAmbientTasks(state.ambientTasks ?? []);
    this.writeConnectorConfigurations(state.connectorConfigurations ?? []);
    this.writeJson(
      "short-term-memory.json",
      state.shortTermMemoryEntries ?? [],
    );
    this.writeJson("long-term-memory.json", state.longTermMemoryEntries ?? []);
  }

  private readJson<T>(name: string): T | null {
    const filePath = join(this.rootDir, name);
    if (!existsSync(filePath)) {
      return null;
    }
    return JSON.parse(readFileSync(filePath, "utf-8")) as T;
  }

  private readAmbientTasks(): AmbientTask[] | null {
    const partitionedTasks = AMBIENT_TASK_BOUNDARIES.map((boundary) =>
      this.readJson<AmbientTask[]>(this.ambientTaskFileName(boundary)),
    );

    if (partitionedTasks.some((tasks) => tasks !== null)) {
      return partitionedTasks.flatMap((tasks) =>
        (tasks ?? []).map(normalizeAmbientTask),
      );
    }

    const legacy = this.readJson<AmbientTask[]>("ambient-tasks.json");
    return legacy ? legacy.map(normalizeAmbientTask) : null;
  }

  private readConnectorConfigurations(): ConnectorConfiguration[] | null {
    const partitionedConfigurations = AMBIENT_TASK_BOUNDARIES.map((boundary) =>
      this.readJson<ConnectorConfiguration[]>(
        this.connectorConfigurationFileName(boundary),
      ),
    );

    if (
      partitionedConfigurations.some((configurations) => configurations !== null)
    ) {
      return partitionedConfigurations.flatMap(
        (configurations) => configurations ?? [],
      );
    }

    return this.readJson<ConnectorConfiguration[]>(
      "connector-configurations.json",
    );
  }

  private writeAmbientTasks(tasks: AmbientTask[]): void {
    this.deleteFile("ambient-tasks.json");

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      this.deleteFile(this.ambientTaskFileName(boundary));
    }

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      const partitionedTasks = tasks.filter(
        (task) => task.boundary === boundary,
      );
      if (partitionedTasks.length > 0) {
        this.writeJson(this.ambientTaskFileName(boundary), partitionedTasks);
      }
    }
  }

  private writeConnectorConfigurations(
    configurations: ConnectorConfiguration[],
  ): void {
    this.deleteFile("connector-configurations.json");

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      this.deleteFile(this.connectorConfigurationFileName(boundary));
    }

    for (const boundary of AMBIENT_TASK_BOUNDARIES) {
      const partitionedConfigurations = configurations.filter(
        (configuration) => configuration.boundary === boundary,
      );
      if (partitionedConfigurations.length > 0) {
        this.writeJson(
          this.connectorConfigurationFileName(boundary),
          partitionedConfigurations,
        );
      }
    }
  }

  private ambientTaskFileName(boundary: Boundary): string {
    return `ambient-tasks.${boundary}.json`;
  }

  private connectorConfigurationFileName(boundary: Boundary): string {
    return `connector-configurations.${boundary}.json`;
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
