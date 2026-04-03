import { dirname, join } from "node:path";
import type {
  AmbientTask,
  Boundary,
  ConnectorCapabilityMode,
  ConnectorConfiguration,
  ConnectorKind,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import {
  buildDefaultConnectorConfigurations as buildDefaultConnectorConfigurationsShared,
  hasConnectorCapability,
  sanitizeConnectorConfiguration,
} from "@symphony/shared";
import {
  FileLocalControlPlaneStore,
  type LocalControlPlaneStore,
  type LocalControlPlaneStoreState,
  SqliteLocalControlPlaneStore,
} from "./local-control-plane-store.js";
import { ingestCaptureText } from "./text-intake.js";

export interface LocalControlPlaneSnapshot {
  selectedBoundary: Boundary;
  ambientTasks: AmbientTask[];
  connectorConfigurations: ConnectorConfiguration[];
  shortTermMemoryEntries: ShortTermMemoryEntry[];
  longTermMemoryEntries: LongTermMemoryEntry[];
  approvalQueue: AmbientTask[];
  ambiguousQueue: AmbientTask[];
  updatedAt: string;
}

function buildDefaultConnectorConfigurations(): ConnectorConfiguration[] {
  return buildDefaultConnectorConfigurationsShared();
}

const DEFAULT_SNAPSHOT: LocalControlPlaneSnapshot = {
  selectedBoundary: "work",
  ambientTasks: [],
  connectorConfigurations: buildDefaultConnectorConfigurations(),
  shortTermMemoryEntries: [],
  longTermMemoryEntries: [],
  approvalQueue: [],
  ambiguousQueue: [],
  updatedAt: new Date(0).toISOString(),
};

export class LocalControlPlane {
  private readonly store: LocalControlPlaneStore;
  private snapshot: LocalControlPlaneSnapshot;

  constructor(storeOrPath: LocalControlPlaneStore | string) {
    this.store =
      typeof storeOrPath === "string"
        ? this.createStoreWithMigration(storeOrPath)
        : storeOrPath;
    this.snapshot = this.loadSnapshot();
  }

  private createStoreWithMigration(path: string): LocalControlPlaneStore {
    if (!path.endsWith(".sqlite")) {
      return new FileLocalControlPlaneStore(path);
    }

    const sqliteStore = new SqliteLocalControlPlaneStore(path);
    const existing = sqliteStore.load();
    if (existing) {
      return sqliteStore;
    }

    const legacyDir = join(dirname(path), "local-control-plane");
    const legacyStore = new FileLocalControlPlaneStore(legacyDir);
    const legacyState = legacyStore.load();
    if (legacyState) {
      sqliteStore.save(legacyState);
    }

    return sqliteStore;
  }

  getSnapshot(): LocalControlPlaneSnapshot {
    return {
      ...this.snapshot,
      ambientTasks: [...this.snapshot.ambientTasks],
      connectorConfigurations: [...this.snapshot.connectorConfigurations],
      shortTermMemoryEntries: [...this.snapshot.shortTermMemoryEntries],
      longTermMemoryEntries: [...this.snapshot.longTermMemoryEntries],
      approvalQueue: [...this.snapshot.approvalQueue],
      ambiguousQueue: [...this.snapshot.ambiguousQueue],
    };
  }

  setSelectedBoundary(boundary: Boundary): LocalControlPlaneSnapshot {
    this.snapshot = {
      ...this.snapshot,
      selectedBoundary: boundary,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  replaceConnectorConfigurations(
    configurations: ConnectorConfiguration[],
  ): LocalControlPlaneSnapshot {
    this.snapshot = {
      ...this.snapshot,
      connectorConfigurations: configurations.map(sanitizeConnectorConfiguration),
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  upsertConnectorConfiguration(
    configuration: ConnectorConfiguration,
  ): LocalControlPlaneSnapshot {
    const sanitizedConfiguration = sanitizeConnectorConfiguration(configuration);
    const connectorConfigurations = [...this.snapshot.connectorConfigurations];
    const existingIndex = connectorConfigurations.findIndex(
      (entry) => entry.id === sanitizedConfiguration.id,
    );

    if (existingIndex === -1) {
      connectorConfigurations.push(sanitizedConfiguration);
    } else {
      connectorConfigurations[existingIndex] = sanitizedConfiguration;
    }

    this.snapshot = {
      ...this.snapshot,
      connectorConfigurations,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  isConnectorActionAllowed(
    boundary: Boundary,
    connector: ConnectorKind,
    mode: ConnectorCapabilityMode,
  ): boolean {
    const configuration = this.snapshot.connectorConfigurations.find(
      (entry) =>
        entry.boundary === boundary &&
        entry.connector === connector &&
        entry.enabled,
    );

    if (!configuration) {
      return false;
    }

    return hasConnectorCapability(configuration, mode);
  }

  upsertAmbientTask(task: AmbientTask): LocalControlPlaneSnapshot {
    const ambientTasks = [...this.snapshot.ambientTasks];
    const existingIndex = ambientTasks.findIndex((entry) => entry.id === task.id);

    if (existingIndex === -1) {
      ambientTasks.push(task);
    } else {
      ambientTasks[existingIndex] = task;
    }

    this.snapshot = this.withDerivedQueues({
      ...this.snapshot,
      ambientTasks,
      updatedAt: new Date().toISOString(),
    });
    this.persist();
    return this.getSnapshot();
  }

  replaceShortTermMemoryEntries(
    entries: ShortTermMemoryEntry[],
  ): LocalControlPlaneSnapshot {
    this.snapshot = {
      ...this.snapshot,
      shortTermMemoryEntries: [...entries],
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  replaceLongTermMemoryEntries(
    entries: LongTermMemoryEntry[],
  ): LocalControlPlaneSnapshot {
    this.snapshot = {
      ...this.snapshot,
      longTermMemoryEntries: [...entries],
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  ingestTextCapture(input: string, boundary: Boundary): LocalControlPlaneSnapshot {
    const tasks = ingestCaptureText(input, {
      boundary,
      sourceIdPrefix: "electron-capture",
    });

    let nextSnapshot = this.snapshot;
    for (const task of tasks) {
      nextSnapshot = this.withUpsertedTask(nextSnapshot, task);
    }
    this.snapshot = {
      ...nextSnapshot,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  private loadSnapshot(): LocalControlPlaneSnapshot {
    const persisted = this.store.load();
    if (persisted) {
      return this.withDerivedQueues({
        ...DEFAULT_SNAPSHOT,
        ...persisted,
        connectorConfigurations:
          persisted.connectorConfigurations.length > 0
            ? persisted.connectorConfigurations
            : DEFAULT_SNAPSHOT.connectorConfigurations,
      });
    }

    return {
      ...DEFAULT_SNAPSHOT,
      updatedAt: new Date().toISOString(),
    };
  }

  private withDerivedQueues(
    snapshot: LocalControlPlaneSnapshot,
  ): LocalControlPlaneSnapshot {
    const approvalQueue = snapshot.ambientTasks.filter(
      (task) =>
        task.boundary !== "ambiguous" &&
        task.state.approvalStatus === "needs_review",
    );
    const ambiguousQueue = snapshot.ambientTasks.filter(
      (task) => task.boundary === "ambiguous",
    );

    return {
      ...snapshot,
      approvalQueue,
      ambiguousQueue,
    };
  }

  private withUpsertedTask(
    snapshot: LocalControlPlaneSnapshot,
    task: AmbientTask,
  ): LocalControlPlaneSnapshot {
    const ambientTasks = [...snapshot.ambientTasks];
    const existingIndex = ambientTasks.findIndex((entry) => entry.id === task.id);

    if (existingIndex === -1) {
      ambientTasks.push(task);
    } else {
      ambientTasks[existingIndex] = task;
    }

    return this.withDerivedQueues({
      ...snapshot,
      ambientTasks,
    });
  }

  private persist(): void {
    const persistedState: LocalControlPlaneStoreState = {
      selectedBoundary: this.snapshot.selectedBoundary,
      ambientTasks: this.snapshot.ambientTasks,
      connectorConfigurations: this.snapshot.connectorConfigurations,
      shortTermMemoryEntries: this.snapshot.shortTermMemoryEntries,
      longTermMemoryEntries: this.snapshot.longTermMemoryEntries,
      updatedAt: this.snapshot.updatedAt,
    };

    try {
      this.store.save(persistedState);
    } catch {
      // 永続化失敗は現時点では致命的にしない
    }
  }
}
