import type {
  AmbientTask,
  Boundary,
  ConnectorCapabilityMode,
  ConnectorConfiguration,
  ConnectorKind,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { hasConnectorCapability } from "@symphony/shared";
import {
  FileLocalControlPlaneStore,
  type LocalControlPlaneStore,
  type LocalControlPlaneStoreState,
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
  return [
    {
      id: "work-email-default",
      connector: "email",
      boundary: "work",
      accountId: "work-email-primary",
      label: "Work Email",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
      notes: "送信は人間レビュー必須",
    },
    {
      id: "work-slack-default",
      connector: "slack",
      boundary: "work",
      accountId: "work-slack-primary",
      label: "Work Slack",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
    },
    {
      id: "work-calendar-default",
      connector: "calendar",
      boundary: "work",
      accountId: "work-calendar-primary",
      label: "Work Calendar",
      enabled: true,
      modes: ["read"],
      source: "default",
    },
    {
      id: "work-line-works-default",
      connector: "line_works",
      boundary: "work",
      accountId: "work-line-works-primary",
      label: "Work LINE WORKS",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
      notes: "computer use は read-only / draft-only",
    },
    {
      id: "private-email-default",
      connector: "email",
      boundary: "private",
      accountId: "private-email-primary",
      label: "Private Email",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
    },
    {
      id: "private-slack-default",
      connector: "slack",
      boundary: "private",
      accountId: "private-slack-primary",
      label: "Private Slack",
      enabled: true,
      modes: ["read", "draft"],
      source: "default",
    },
    {
      id: "private-calendar-default",
      connector: "calendar",
      boundary: "private",
      accountId: "private-calendar-primary",
      label: "Private Calendar",
      enabled: true,
      modes: ["read", "write"],
      source: "default",
    },
  ];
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
        ? new FileLocalControlPlaneStore(storeOrPath)
        : storeOrPath;
    this.snapshot = this.loadSnapshot();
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
      connectorConfigurations: [...configurations],
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.getSnapshot();
  }

  upsertConnectorConfiguration(
    configuration: ConnectorConfiguration,
  ): LocalControlPlaneSnapshot {
    const connectorConfigurations = [...this.snapshot.connectorConfigurations];
    const existingIndex = connectorConfigurations.findIndex(
      (entry) => entry.id === configuration.id,
    );

    if (existingIndex === -1) {
      connectorConfigurations.push(configuration);
    } else {
      connectorConfigurations[existingIndex] = configuration;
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
