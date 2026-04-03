import type { Boundary, MemoryEntry, ShortTermMemoryKind } from "@symphony/shared";
import type { AmbientStore } from "./ambient-store.js";
import { createShortTermMemoryEntry } from "./ambient-memory-service.js";

/**
 * Maps MemoryEntry.tags to a ShortTermMemoryKind.
 * Recognized tag patterns:
 *   - "code" / "refactor" / "impl" -> code_context
 *   - "comm" / "slack" / "email"   -> communication_context
 *   - "event" / "meeting"          -> event_context
 *   - default                      -> task_context
 */
function inferKindFromTags(tags?: string[]): ShortTermMemoryKind {
  if (!tags || tags.length === 0) {
    return "task_context";
  }

  const joined = tags.join(" ").toLowerCase();

  if (joined.includes("code") || joined.includes("refactor") || joined.includes("impl")) {
    return "code_context";
  }

  if (joined.includes("comm") || joined.includes("slack") || joined.includes("email")) {
    return "communication_context";
  }

  if (joined.includes("event") || joined.includes("meeting")) {
    return "event_context";
  }

  return "task_context";
}

/**
 * Bridges a MemoryStore entry to the ambient memory system.
 * When an agent saves via memory_save tool, this function creates
 * a corresponding ShortTermMemoryEntry in the AmbientStore so that
 * agent-stored facts can participate in auto-promotion.
 */
export function syncMemoryEntryToAmbient(
  entry: MemoryEntry,
  store: AmbientStore,
  boundary: Boundary,
): void {
  const kind = inferKindFromTags(entry.tags);
  const now = new Date(entry.updatedAt).toISOString();

  const stmEntry = createShortTermMemoryEntry({
    boundary,
    kind,
    content: entry.value,
    sourceRefs: [`memory:${entry.key}`],
    now,
  });

  store.saveShortTermMemory(stmEntry);
}
