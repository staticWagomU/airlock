import { createHash } from "node:crypto";
import type {
  AmbientTask,
  Boundary,
  LongTermMemoryEntry,
  LongTermMemoryKind,
  PromotionCandidate,
  ShortTermMemoryEntry,
  ShortTermMemoryKind,
} from "@symphony/shared";
import type { AmbientStore } from "./ambient-store.js";

const DEFAULT_SHORT_TERM_TTL_HOURS = 72;
const AUTO_PROMOTION_OBSERVED_THRESHOLD = 2;

/**
 * Confidence threshold for auto-promotion.
 * Tasks above this threshold are promoted directly to long-term memory.
 * Tasks below are queued as PromotionCandidates for user review.
 */
export const AUTO_PROMOTION_CONFIDENCE_THRESHOLD = 0.8;

/**
 * Patterns that indicate noisy/low-value content that should not be
 * auto-promoted to long-term memory.
 */
export const NOISY_CONTENT_PATTERNS = {
  /** URL-only: content is just a URL with optional whitespace */
  urlOnly: /^\s*https?:\/\/\S+\s*$/,
  /** ISO date or datetime only */
  timestampOnly: /^\s*\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?\s*$/,
  /** Single emoji (covers most common emoji ranges) */
  singleEmoji: /^\s*[\p{Emoji_Presentation}\p{Extended_Pictographic}]\s*$/u,
} as const;

const MIN_CONTENT_LENGTH = 10;

/**
 * Returns true if the content is too noisy/low-value for auto-promotion.
 * Noisy content includes: very short strings, URL-only, timestamp-only,
 * single emoji, and empty/whitespace-only strings.
 */
export function isNoisyContent(content: string): boolean {
  const trimmed = content.trim();

  if (trimmed.length < MIN_CONTENT_LENGTH) {
    return true;
  }

  if (NOISY_CONTENT_PATTERNS.urlOnly.test(content)) {
    return true;
  }

  if (NOISY_CONTENT_PATTERNS.timestampOnly.test(content)) {
    return true;
  }

  if (NOISY_CONTENT_PATTERNS.singleEmoji.test(content)) {
    return true;
  }

  return false;
}

/**
 * Normalize content for comparison: lowercase, trim, collapse whitespace.
 */
function normalizeContent(content: string): string {
  return content.toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Search existing long-term memory for a similar entry using normalized
 * content matching (lowercase, trim, collapse whitespace).
 * Returns the first matching entry or null.
 */
export function findSimilarLongTermEntry(
  store: AmbientStore,
  boundary: Boundary,
  fact: string,
): LongTermMemoryEntry | null {
  if (boundary === "ambiguous") {
    return null;
  }

  const normalized = normalizeContent(fact);
  const entries = store.listLongTermMemory(boundary) ?? [];

  return (
    entries.find((entry) => normalizeContent(entry.fact) === normalized) ?? null
  );
}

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

export function attachLongTermMemoryToTask(
  task: AmbientTask,
  entry: LongTermMemoryEntry,
): AmbientTask {
  const longTerm = Array.from(new Set([...task.memoryRefs.longTerm, entry.id]));

  return {
    ...task,
    memoryRefs: {
      ...task.memoryRefs,
      longTerm,
    },
    audit: {
      ...task.audit,
      updatedAt: entry.updatedAt,
    },
  };
}

function inferLongTermKindFromShortTerm(
  task: AmbientTask,
  entry: ShortTermMemoryEntry,
): LongTermMemoryKind {
  if (task.source.kind === "calendar") return "meeting_fact";
  if (
    task.source.kind === "todo_text" ||
    task.source.kind === "manual" ||
    task.source.kind === "slack" ||
    task.source.kind === "email" ||
    task.source.kind === "line_works"
  ) {
    const text = `${task.original.text} ${entry.content}`.toLowerCase();
    if (text.includes("http://") || text.includes("https://") || text.includes("repo")) {
      return "project_fact";
    }
    if (text.includes("prefer") || text.includes("好み")) {
      return "preference_fact";
    }
  }
  return "rule_fact";
}

export function autoPromoteShortTermMemory(args: {
  store: AmbientStore;
  task: AmbientTask;
  entry: ShortTermMemoryEntry;
}): LongTermMemoryEntry | null {
  if (args.entry.boundary === "ambiguous") {
    return null;
  }

  if (isNoisyContent(args.entry.content)) {
    return null;
  }

  const matchingEntries = args.store
    .listShortTermMemory(args.entry.boundary)
    ?.filter(
      (candidate) =>
        candidate.content.trim() === args.entry.content.trim() &&
        candidate.id !== args.entry.id,
    ) ?? [];

  if (matchingEntries.length + 1 < AUTO_PROMOTION_OBSERVED_THRESHOLD) {
    return null;
  }

  const entryIds = [args.entry.id, ...matchingEntries.map((entry) => entry.id)];
  const kind = inferLongTermKindFromShortTerm(args.task, args.entry);
  const confidence = args.task.enrichment.confidence;

  // High confidence: promote directly to long-term memory
  if (confidence >= AUTO_PROMOTION_CONFIDENCE_THRESHOLD) {
    return promoteShortTermMemory({
      store: args.store,
      entryIds,
      fact: args.entry.content,
      kind,
      now: args.entry.updatedAt,
    });
  }

  // Low confidence: queue as promotion candidate for user review
  const boundary = args.entry.boundary as Exclude<typeof args.entry.boundary, "ambiguous">;
  const candidate: PromotionCandidate = {
    id: `pc-${hashId([boundary, kind, args.entry.content.trim()])}`,
    boundary,
    entries: entryIds,
    suggestedFact: args.entry.content.trim(),
    suggestedKind: kind,
    confidence,
    status: "pending",
    createdAt: args.entry.updatedAt,
  };
  args.store.savePromotionCandidate(candidate);
  return null;
}

export function saveTaskWithInitialMemory(
  store: AmbientStore,
  task: AmbientTask,
): {
  task: AmbientTask;
  shortTermEntry: ShortTermMemoryEntry;
  longTermEntry?: LongTermMemoryEntry;
} {
  const shortTermEntry = createInitialShortTermMemoryForTask(task, task.audit.updatedAt);
  store.saveShortTermMemory(shortTermEntry);
  let updatedTask = attachShortTermMemoryToTask(task, shortTermEntry);
  const longTermEntry = autoPromoteShortTermMemory({
    store,
    task: updatedTask,
    entry: shortTermEntry,
  });
  if (longTermEntry) {
    updatedTask = attachLongTermMemoryToTask(updatedTask, longTermEntry);
  }
  store.saveTask(updatedTask);
  return { task: updatedTask, shortTermEntry, longTermEntry: longTermEntry ?? undefined };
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
    ?.filter((entry) => args.entryIds.includes(entry.id)) ?? [];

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
  const existing = findSimilarLongTermEntry(args.store, boundary, args.fact);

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
