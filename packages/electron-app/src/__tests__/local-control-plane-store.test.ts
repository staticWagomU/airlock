import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type {
  AmbientTask,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import { afterEach, describe, expect, it } from "vitest";
import {
  FileLocalControlPlaneStore,
  type LocalControlPlaneStoreState,
} from "../local-control-plane-store.js";

const tempDirs: string[] = [];

function createStoreDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "symphony-local-control-store-"));
  tempDirs.push(dir);
  return dir;
}

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-1",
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

  it("persists metadata, tasks, and memory in separate files", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    const state: LocalControlPlaneStoreState = {
      selectedBoundary: "private",
      ambientTasks: [createAmbientTask()],
      connectorConfigurations: [],
      shortTermMemoryEntries: [createShortTermEntry()],
      longTermMemoryEntries: [createLongTermEntry()],
      updatedAt: "2026-04-03T00:00:00Z",
    };

    store.save(state);

    const metadata = JSON.parse(
      readFileSync(join(dir, "metadata.json"), "utf-8"),
    ) as { selectedBoundary: string };
    const tasks = JSON.parse(
      readFileSync(join(dir, "ambient-tasks.json"), "utf-8"),
    ) as AmbientTask[];

    expect(metadata.selectedBoundary).toBe("private");
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.id).toBe("ambient-1");
  });

  it("restores previously saved state", () => {
    const dir = createStoreDir();
    const store = new FileLocalControlPlaneStore(dir);

    store.save({
      selectedBoundary: "work",
      ambientTasks: [createAmbientTask({ id: "task-1" })],
      connectorConfigurations: [],
      shortTermMemoryEntries: [createShortTermEntry()],
      longTermMemoryEntries: [createLongTermEntry()],
      updatedAt: "2026-04-03T00:00:00Z",
    });

    const restored = store.load();
    expect(restored?.selectedBoundary).toBe("work");
    expect(restored?.ambientTasks).toHaveLength(1);
    expect(restored?.shortTermMemoryEntries).toHaveLength(1);
    expect(restored?.longTermMemoryEntries).toHaveLength(1);
  });
});
