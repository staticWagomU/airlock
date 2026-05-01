import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import type {
  AmbientTask,
  ConnectorConfiguration,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@airlock/shared";
import { afterEach, describe, expect, it } from "vitest";
import {
  FileLocalControlPlaneStore,
  SqliteLocalControlPlaneStore,
  type LocalControlPlaneStoreState,
} from "../local-control-plane-store.js";

const tempDirs: string[] = [];

function createStoreDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "airlock-local-control-store-"));
  tempDirs.push(dir);
  return dir;
}

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
    kind: "coding",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-04-03T00:00:00Z",
    },
    original: {
      text: "Review reply context",
    },
    state: {
      kind: "new",
      approvalStatus: "auto",
    },
    enrichment: {
      nextActions: [],
      relatedLinks: [],
      confidence: 0.7,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    dispatch: {
      preferredExecution: "none",
    },
    audit: {
      createdAt: "2026-04-03T00:00:00Z",
      updatedAt: "2026-04-03T00:00:00Z",
    },
    ...overrides,
  };
}

function createShortTermEntry(
  overrides: Partial<ShortTermMemoryEntry> = {},
): ShortTermMemoryEntry {
  return {
    id: "stm-1",
    boundary: "work",
    kind: "task_context",
    content: "Recent context",
    sourceRefs: [],
    createdAt: "2026-04-03T00:00:00Z",
    updatedAt: "2026-04-03T00:00:00Z",
    expiresAt: "2026-04-04T00:00:00Z",
    ...overrides,
  };
}

function createConnectorConfiguration(
  overrides: Partial<ConnectorConfiguration> = {},
): ConnectorConfiguration {
  return {
    id: "work-slack-default",
    connector: "slack",
    boundary: "work",
    accountId: "work-slack-primary",
    label: "Work Slack",
    enabled: true,
    modes: ["read", "draft"],
    source: "user",
    ...overrides,
  };
}

function createLongTermEntry(
  overrides: Partial<LongTermMemoryEntry> = {},
): LongTermMemoryEntry {
  return {
    id: "ltm-1",
    boundary: "private",
    kind: "project_fact",
    fact: "Personal project uses pnpm",
    sourceRefs: [],
    observedCount: 1,
    promotedFrom: [],
    createdAt: "2026-04-03T00:00:00Z",
    updatedAt: "2026-04-03T00:00:00Z",
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("FileLocalControlPlaneStore", () => {
  it("returns null when files are missing", () => {
    const store = new FileLocalControlPlaneStore(createStoreDir());
    expect(store.load()).toBeNull();
  });

  it("persists ambient tasks in boundary-specific files", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    const state: LocalControlPlaneStoreState = {
      selectedBoundary: "private",
      ambientTasks: [
        createAmbientTask({ id: "work-task", boundary: "work" }),
        createAmbientTask({ id: "private-task", boundary: "private" }),
        createAmbientTask({ id: "ambiguous-task", boundary: "ambiguous" }),
      ],
      connectorConfigurations: [],
      shortTermMemoryEntries: [createShortTermEntry()],
      longTermMemoryEntries: [createLongTermEntry()],
      updatedAt: "2026-04-03T00:00:00Z",
    };

    store.save(state);

    const metadata = JSON.parse(
      readFileSync(join(dir, "metadata.json"), "utf-8"),
    ) as { selectedBoundary: string };
    const workTasks = JSON.parse(
      readFileSync(join(dir, "ambient-tasks.work.json"), "utf-8"),
    ) as AmbientTask[];
    const privateTasks = JSON.parse(
      readFileSync(join(dir, "ambient-tasks.private.json"), "utf-8"),
    ) as AmbientTask[];
    const ambiguousTasks = JSON.parse(
      readFileSync(join(dir, "ambient-tasks.ambiguous.json"), "utf-8"),
    ) as AmbientTask[];

    expect(metadata.selectedBoundary).toBe("private");
    expect(workTasks).toHaveLength(1);
    expect(workTasks[0]?.id).toBe("work-task");
    expect(privateTasks).toHaveLength(1);
    expect(privateTasks[0]?.id).toBe("private-task");
    expect(ambiguousTasks).toHaveLength(1);
    expect(ambiguousTasks[0]?.id).toBe("ambiguous-task");
    expect(existsSync(join(dir, "ambient-tasks.json"))).toBe(false);
  });

  it("persists connector configurations in boundary-specific files", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    const state: LocalControlPlaneStoreState = {
      selectedBoundary: "private",
      ambientTasks: [],
      connectorConfigurations: [
        createConnectorConfiguration({ id: "work-slack", boundary: "work" }),
        createConnectorConfiguration({
          id: "private-slack",
          boundary: "private",
          connector: "slack",
          accountId: "private-slack-primary",
          label: "Private Slack",
        }),
        createConnectorConfiguration({
          id: "ambiguous-slack",
          boundary: "ambiguous",
          connector: "slack",
          accountId: "ambiguous-slack-primary",
          label: "Ambiguous Slack",
        }),
      ],
      shortTermMemoryEntries: [],
      longTermMemoryEntries: [],
      updatedAt: "2026-04-03T00:00:00Z",
    };

    store.save(state);

    const workConfigurations = JSON.parse(
      readFileSync(join(dir, "connector-configurations.work.json"), "utf-8"),
    ) as ConnectorConfiguration[];
    const privateConfigurations = JSON.parse(
      readFileSync(join(dir, "connector-configurations.private.json"), "utf-8"),
    ) as ConnectorConfiguration[];
    const ambiguousConfigurations = JSON.parse(
      readFileSync(join(dir, "connector-configurations.ambiguous.json"), "utf-8"),
    ) as ConnectorConfiguration[];

    expect(workConfigurations).toHaveLength(1);
    expect(workConfigurations[0]?.id).toBe("work-slack");
    expect(privateConfigurations).toHaveLength(1);
    expect(privateConfigurations[0]?.id).toBe("private-slack");
    expect(ambiguousConfigurations).toHaveLength(1);
    expect(ambiguousConfigurations[0]?.id).toBe("ambiguous-slack");
    expect(existsSync(join(dir, "connector-configurations.json"))).toBe(false);
  });

  it("restores previously saved state", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    store.save({
      selectedBoundary: "work",
      ambientTasks: [
        createAmbientTask({ id: "work-task", boundary: "work" }),
        createAmbientTask({ id: "private-task", boundary: "private" }),
      ],
      connectorConfigurations: [],
      shortTermMemoryEntries: [createShortTermEntry()],
      longTermMemoryEntries: [createLongTermEntry()],
      updatedAt: "2026-04-03T00:00:00Z",
    });

    const restored = store.load();
    expect(restored?.selectedBoundary).toBe("work");
    expect(restored?.ambientTasks.map((task) => task.id)).toEqual([
      "work-task",
      "private-task",
    ]);
    expect(restored?.shortTermMemoryEntries).toHaveLength(1);
    expect(restored?.longTermMemoryEntries).toHaveLength(1);
  });

  it("loads legacy ambient task files when boundary partitions do not exist", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    writeFileSync(
      join(dir, "metadata.json"),
      JSON.stringify(
        {
          selectedBoundary: "private",
          updatedAt: "2026-04-03T00:00:00Z",
        },
        null,
        2,
      ),
    );
    writeFileSync(
      join(dir, "ambient-tasks.json"),
      JSON.stringify([createAmbientTask({ id: "legacy-task" })], null, 2),
    );

    const restored = store.load();

    expect(restored?.ambientTasks).toHaveLength(1);
    expect(restored?.ambientTasks[0]?.id).toBe("legacy-task");
  });

  it("loads legacy connector configuration files when boundary partitions do not exist", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    writeFileSync(
      join(dir, "metadata.json"),
      JSON.stringify(
        {
          selectedBoundary: "work",
          updatedAt: "2026-04-03T00:00:00Z",
        },
        null,
        2,
      ),
    );
    writeFileSync(
      join(dir, "connector-configurations.json"),
      JSON.stringify([createConnectorConfiguration({ id: "legacy-config" })], null, 2),
    );

    const restored = store.load();

    expect(restored?.connectorConfigurations).toHaveLength(1);
    expect(restored?.connectorConfigurations[0]?.id).toBe("legacy-config");
  });
});

describe("SqliteLocalControlPlaneStore", () => {
  it("returns null when database has no rows", () => {
    const store = new SqliteLocalControlPlaneStore(
      join(createStoreDir(), "local-control-plane.sqlite"),
    );
    expect(store.load()).toBeNull();
  });

  it("persists and restores state", () => {
    const dbPath = join(createStoreDir(), "local-control-plane.sqlite");
    const store = new SqliteLocalControlPlaneStore(dbPath);

    store.save({
      selectedBoundary: "private",
      ambientTasks: [
        createAmbientTask({ id: "work-task", boundary: "work" }),
        createAmbientTask({ id: "private-task", boundary: "private" }),
      ],
      connectorConfigurations: [],
      shortTermMemoryEntries: [createShortTermEntry()],
      longTermMemoryEntries: [createLongTermEntry()],
      updatedAt: "2026-04-03T00:00:00Z",
    });

    const db = new DatabaseSync(dbPath);
    const keys = db
      .prepare(
        "SELECT key, value FROM local_control_plane_store ORDER BY key",
      )
      .all() as Array<{ key: string; value: string }>;
    db.close();

    expect(keys.map((row) => row.key)).toEqual([
      "ambient_tasks_private",
      "ambient_tasks_work",
      "connector_configurations",
      "long_term_memory",
      "metadata",
      "short_term_memory",
    ]);

    const restored = store.load();
    expect(restored?.selectedBoundary).toBe("private");
    expect(restored?.ambientTasks.map((task) => task.id)).toEqual([
      "work-task",
      "private-task",
    ]);
    expect(restored?.shortTermMemoryEntries).toHaveLength(1);
    expect(restored?.longTermMemoryEntries).toHaveLength(1);
  });

  it("persists connector configurations in boundary-specific rows", () => {
    const dbPath = join(createStoreDir(), "local-control-plane.sqlite");
    const store = new SqliteLocalControlPlaneStore(dbPath);

    store.save({
      selectedBoundary: "private",
      ambientTasks: [],
      connectorConfigurations: [
        createConnectorConfiguration({ id: "work-slack", boundary: "work" }),
        createConnectorConfiguration({
          id: "private-slack",
          boundary: "private",
          connector: "slack",
          accountId: "private-slack-primary",
          label: "Private Slack",
        }),
      ],
      shortTermMemoryEntries: [],
      longTermMemoryEntries: [],
      updatedAt: "2026-04-03T00:00:00Z",
    });

    const db = new DatabaseSync(dbPath);
    const keys = db
      .prepare(
        "SELECT key, value FROM local_control_plane_store ORDER BY key",
      )
      .all() as Array<{ key: string; value: string }>;
    db.close();

    expect(keys.map((row) => row.key)).toEqual([
      "connector_configurations_private",
      "connector_configurations_work",
      "long_term_memory",
      "metadata",
      "short_term_memory",
    ]);
  });

  it("loads legacy connector configuration rows when boundary partitions do not exist", () => {
    const dbPath = join(createStoreDir(), "local-control-plane.sqlite");
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE IF NOT EXISTS local_control_plane_store (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `);
    db.prepare(
      `
        INSERT INTO local_control_plane_store (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
    ).run(
      "connector_configurations",
      JSON.stringify([createConnectorConfiguration({ id: "legacy-config" })]),
    );
    db.close();

    const store = new SqliteLocalControlPlaneStore(dbPath);
    const restored = store.load();

    expect(restored?.connectorConfigurations).toHaveLength(1);
    expect(restored?.connectorConfigurations[0]?.id).toBe("legacy-config");
  });
});
