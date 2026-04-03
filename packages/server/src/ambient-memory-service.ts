import { createHash } from "node:crypto";
import type {
  AmbientTask,
  LongTermMemoryEntry,
  LongTermMemoryKind,
  ShortTermMemoryEntry,
  ShortTermMemoryKind,
} from "@symphony/shared";
import type { AmbientStore } from "./ambient-store.js";

const DEFAULT_SHORT_TERM_TTL_HOURS = 72;

function hashId(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12);
}

export function createShortTermMemoryEntry(args: {
  boundary: AmbientTask["boundary"];
  kind: ShortTermMemoryKind;
  content: string;
  sourceRefs?: string[];
  taskId?: string;
  now?: string;
  ttlHours?: number;
}): ShortTermMemoryEntry {
  const now = args.now ?? new Date().toISOString();
  const ttlHours = args.ttlHours ?? DEFAULT_SHORT_TERM_TTL_HOURS;
  const expiresAt = new Date(
    new Date(now).getTime() + ttlHours * 60 * 60 * 1000,
  ).toISOString();

  return {
    id: `stm-${hashId([args.boundary, args.kind, args.content, args.taskId ?? ""])}`,
    boundary: args.boundary,
    kind: args.kind,
    content: args.content,
    sourceRefs: args.sourceRefs ?? [],
    taskId: args.taskId,
    createdAt: now,
    updatedAt: now,
    expiresAt,
  };
}

export function createInitialShortTermMemoryForTask(
  task: AmbientTask,
  now?: string,
): ShortTermMemoryEntry {
  return createShortTermMemoryEntry({
    boundary: task.boundary,
    kind: "task_context",
    content: task.enrichment.summary ?? task.original.text,
    sourceRefs: [task.id, task.source.sourceId],
    taskId: task.id,
    now,
  });
}

export function attachShortTermMemoryToTask(
  task: AmbientTask,
  entry: ShortTermMemoryEntry,
): AmbientTask {
  const shortTerm = Array.from(
    new Set([...task.memoryRefs.shortTerm, entry.id]),
  );

  return {
    ...task,
    memoryRefs: {
      ...task.memoryRefs,
      shortTerm,
    },
    audit: {
      ...task.audit,
      updatedAt: entry.updatedAt,
    },
  };
}

export function saveTaskWithInitialMemory(
  store: AmbientStore,
  task: AmbientTask,
): { task: AmbientTask; shortTermEntry: ShortTermMemoryEntry } {
  const shortTermEntry = createInitialShortTermMemoryForTask(task, task.audit.updatedAt);
  store.saveShortTermMemory(shortTermEntry);
  const updatedTask = attachShortTermMemoryToTask(task, shortTermEntry);
  store.saveTask(updatedTask);
  return { task: updatedTask, shortTermEntry };
}

export function promoteShortTermMemory(args: {
  store: AmbientStore;
  entryIds: string[];
  fact: string;
  kind: LongTermMemoryKind;
  now?: string;
}): LongTermMemoryEntry | null {
  const entries = args.store
    .listShortTermMemory()
    .filter((entry) => args.entryIds.includes(entry.id));

  if (entries.length === 0) {
    return null;
  }

  const boundaries = new Set(entries.map((entry) => entry.boundary));
  if (boundaries.size !== 1) {
    throw new Error("Cannot promote memory entries across boundaries");
  }

  const boundary = entries[0].boundary;
  if (boundary === "ambiguous") {
    throw new Error("Cannot promote ambiguous memory entries");
  }
  const now = args.now ?? new Date().toISOString();
  const existing = args.store
    .listLongTermMemory(boundary)
    .find(
      (entry) => entry.kind === args.kind && entry.fact.trim() === args.fact.trim(),
    );

  const sourceRefs = Array.from(
    new Set(entries.flatMap((entry) => entry.sourceRefs)),
  );
  const promotedFrom = Array.from(new Set(entries.map((entry) => entry.id)));

  if (existing) {
    const updated: LongTermMemoryEntry = {
      ...existing,
      sourceRefs: Array.from(new Set([...existing.sourceRefs, ...sourceRefs])),
      promotedFrom: Array.from(
        new Set([...existing.promotedFrom, ...promotedFrom]),
      ),
      observedCount: existing.observedCount + entries.length,
      updatedAt: now,
    };
    args.store.saveLongTermMemory(updated);
    return updated;
  }

  const created: LongTermMemoryEntry = {
    id: `ltm-${hashId([boundary, args.kind, args.fact.trim()])}`,
    boundary,
    kind: args.kind,
    fact: args.fact.trim(),
    sourceRefs,
    observedCount: entries.length,
    promotedFrom,
    createdAt: now,
    updatedAt: now,
  };
  args.store.saveLongTermMemory(created);
  return created;
}
