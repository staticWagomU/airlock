import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type {
  AmbientTask,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@airlock/shared";
import { afterEach, describe, expect, it } from "vitest";
import { FileLocalControlPlaneStore } from "../local-control-plane-store.js";
import {
  LocalControlPlane,
  type LocalControlPlaneSnapshot,
} from "../local-control-plane.js";

const tempDirs: string[] = [];

function createStatePath(): string {
  const dir = mkdtempSync(join(tmpdir(), "airlock-local-control-"));
  tempDirs.push(dir);
  return join(dir, "control-plane-state.json");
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
      kind: "enriched",
      approvalStatus: "needs_review",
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

describe("LocalControlPlane", () => {
  it("starts with a default snapshot", () => {
    const controlPlane = new LocalControlPlane(createStatePath());
    const snapshot = controlPlane.getSnapshot();

    expect(snapshot.selectedBoundary).toBe("work");
    expect(snapshot.ambientTasks).toEqual([]);
    expect(snapshot.approvalQueue).toEqual([]);
    expect(snapshot.ambiguousQueue).toEqual([]);
  });

  it("derives approval and ambiguous queues from ambient tasks", () => {
    const controlPlane = new LocalControlPlane(createStatePath());

    controlPlane.upsertAmbientTask(createAmbientTask({ id: "approval-1" }));
    controlPlane.upsertAmbientTask(
      createAmbientTask({
        id: "ambiguous-1",
        boundary: "ambiguous",
      }),
    );

    const snapshot = controlPlane.getSnapshot();
    expect(snapshot.approvalQueue.map((task) => task.id)).toEqual([
      "approval-1",
    ]);
    expect(snapshot.ambiguousQueue.map((task) => task.id)).toEqual([
      "ambiguous-1",
    ]);
  });

  it("persists and restores snapshot state", () => {
    const statePath = createStatePath();
    const first = new LocalControlPlane(statePath);

    first.setSelectedBoundary("private");
    first.upsertAmbientTask(createAmbientTask({ id: "task-1" }));
    first.replaceShortTermMemoryEntries([createShortTermEntry()]);
    first.replaceLongTermMemoryEntries([createLongTermEntry()]);

    const restored = new LocalControlPlane(statePath);
    const snapshot: LocalControlPlaneSnapshot = restored.getSnapshot();

    expect(snapshot.selectedBoundary).toBe("private");
    expect(snapshot.ambientTasks).toHaveLength(1);
    expect(snapshot.shortTermMemoryEntries).toHaveLength(1);
    expect(snapshot.longTermMemoryEntries).toHaveLength(1);
  });

  it("ingests lightweight text capture into ambient tasks", () => {
    const controlPlane = new LocalControlPlane(createStatePath());
    const snapshot = controlPlane.ingestTextCapture(
      "Reply to team @work\nBuy groceries @private",
      "ambiguous",
    );

    expect(snapshot.ambientTasks).toHaveLength(2);
    expect(snapshot.ambientTasks[0]?.boundary).toBe("work");
    expect(snapshot.ambientTasks[1]?.boundary).toBe("private");
  });

  it("sanitizes forbidden connector modes when updating configuration", () => {
    const controlPlane = new LocalControlPlane(createStatePath());
    const snapshot = controlPlane.upsertConnectorConfiguration({
      id: "work-slack-default",
      connector: "slack",
      boundary: "work",
      accountId: "work-slack-primary",
      label: "Work Slack",
      enabled: true,
      modes: ["read", "draft", "send"],
      source: "user",
    });

    expect(
      snapshot.connectorConfigurations.find((entry) => entry.id === "work-slack-default")
        ?.modes,
    ).toEqual(["read", "draft"]);
  });

  it("migrates legacy file-store state into sqlite-backed control plane", () => {
    const stateDir = mkdtempSync(join(tmpdir(), "airlock-local-control-migrate-"));
    tempDirs.push(stateDir);

    const legacyStore = new FileLocalControlPlaneStore(
      join(stateDir, "local-control-plane"),
    );
    legacyStore.save({
      selectedBoundary: "private",
      ambientTasks: [createAmbientTask({ id: "legacy-task" })],
      connectorConfigurations: [],
      shortTermMemoryEntries: [],
      longTermMemoryEntries: [],
      updatedAt: "2026-04-03T00:00:00Z",
    });

    const controlPlane = new LocalControlPlane(
      join(stateDir, "local-control-plane.sqlite"),
    );
    const snapshot = controlPlane.getSnapshot();

    expect(snapshot.selectedBoundary).toBe("private");
    expect(snapshot.ambientTasks[0]?.id).toBe("legacy-task");
  });
});
