import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type {
  AmbientTask,
  Boundary,
  ConnectorConfiguration,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";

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
      const ambientTasks = this.readJson<AmbientTask[]>("ambient-tasks.json");
      const connectorConfigurations = this.readJson<ConnectorConfiguration[]>(
        "connector-configurations.json",
      );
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
    this.writeJson("ambient-tasks.json", state.ambientTasks ?? []);
    this.writeJson(
      "connector-configurations.json",
      state.connectorConfigurations ?? [],
    );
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

  private writeJson(name: string, value: unknown): void {
    const filePath = join(this.rootDir, name);
    writeFileSync(filePath, JSON.stringify(value, null, 2));
  }
}
