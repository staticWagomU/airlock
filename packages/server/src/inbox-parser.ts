import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type AmbientTaskKind,
  type Boundary,
  boundarySchema,
  type ExecutorKind,
  executorKindSchema,
  type InboxEntry,
  parseAmbientTaskKindHint,
  parseInboxLine,
} from "@airlock/shared";
import * as yaml from "js-yaml";
import { splitFrontMatter } from "./workflow-loader.js";

export type ObsidianInboxNoteHints = {
  source?: string;
  boundaryHint?: Boundary;
  taskKind?: AmbientTaskKind;
  executorKind?: ExecutorKind;
  repo?: string;
  branch?: string;
  title?: string;
  processedAt?: string;
};

export type ObsidianInboxNote = {
  entry: InboxEntry;
  hints: ObsidianInboxNoteHints;
  sourcePath?: string;
};

export type ObsidianInboxNoteParseResult =
  | { ok: true; note: ObsidianInboxNote }
  | { ok: false; note: ObsidianInboxNote; error: string };

/**
 * Parse inbox.txt content into InboxEntry array.
 * Skips empty lines, comment lines (starting with #), and processed lines (starting with checkmark or x).
 */
export function parseInbox(content: string): InboxEntry[] {
  const lines = content.split("\n");
  const entries: InboxEntry[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip empty lines
    if (trimmed === "") continue;

    // Skip comment lines
    if (trimmed.startsWith("#")) continue;

    // Skip processed lines (checkmark or x prefix)
    if (trimmed.startsWith("\u2713") || trimmed.startsWith("x ")) continue;

    entries.push(parseInboxLine(trimmed));
  }

  return entries;
}

export function parseObsidianInboxNote(
  content: string,
  options: { sourcePath?: string } = {},
): ObsidianInboxNoteParseResult {
  try {
    const { frontMatter, body } = splitFrontMatter(content);
    const rawFrontMatter = frontMatter
      ? ((yaml.load(frontMatter) ?? {}) as Record<string, unknown>)
      : {};
    const hints = parseObsidianInboxHints(rawFrontMatter);
    const entry = buildObsidianInboxEntry(body, hints);

    return {
      note: { entry, hints, sourcePath: options.sourcePath },
      ok: true,
    };
  } catch (error) {
    const fallbackBody = extractBodyAfterFrontMatter(content).trim();
    const fallbackText = fallbackBody || content.trim() || "Invalid inbox note";
    const hints: ObsidianInboxNoteHints = { boundaryHint: "ambiguous" };
    return {
      error: error instanceof Error ? error.message : String(error),
      note: {
        entry: {
          description: fallbackText,
          raw: fallbackText,
        },
        hints,
        sourcePath: options.sourcePath,
      },
      ok: false,
    };
  }
}

export async function readObsidianInboxNotes(
  inboxDir: string,
  options: { includeProcessed?: boolean; stableReadMs?: number } = {},
): Promise<ObsidianInboxNoteParseResult[]> {
  const dirents = await readdir(inboxDir, { withFileTypes: true });
  const files = dirents
    .filter(
      (dirent) =>
        dirent.isFile() &&
        dirent.name.endsWith(".md") &&
        !dirent.name.startsWith("."),
    )
    .map((dirent) => dirent.name)
    .sort();
  const results: ObsidianInboxNoteParseResult[] = [];

  for (const file of files) {
    const sourcePath = join(inboxDir, file);
    const content = options.stableReadMs
      ? await readStableTextFile(sourcePath, options.stableReadMs)
      : await readFile(sourcePath, "utf-8");
    const result = parseObsidianInboxNote(content, { sourcePath });
    if (!options.includeProcessed && result.note.hints.processedAt) {
      continue;
    }
    results.push(result);
  }

  return results;
}

export async function markObsidianInboxNoteProcessed(
  filePath: string,
  processedAt = new Date().toISOString(),
): Promise<void> {
  const content = await readFile(filePath, "utf-8");
  const { frontMatter, body } = splitFrontMatter(content);
  const data = frontMatter
    ? ((yaml.load(frontMatter) ?? {}) as Record<string, unknown>)
    : {};
  data.airlock_processed_at = processedAt;
  const nextFrontMatter = yaml.dump(data, {
    lineWidth: -1,
    noRefs: true,
    sortKeys: true,
  });
  await writeFile(
    filePath,
    `---\n${nextFrontMatter}---\n${body.trim()}\n`,
    "utf-8",
  );
}

/**
 * Mark a specific line as processed by prefixing it with a checkmark.
 */
export function markLineAsProcessed(
  content: string,
  lineIndex: number,
): string {
  const lines = content.split("\n");

  if (lineIndex < 0 || lineIndex >= lines.length) {
    throw new RangeError(
      `lineIndex ${lineIndex} is out of range (0-${lines.length - 1})`,
    );
  }

  lines[lineIndex] = `\u2713 ${lines[lineIndex]}`;
  return lines.join("\n");
}

function parseObsidianInboxHints(
  frontMatter: Record<string, unknown>,
): ObsidianInboxNoteHints {
  return {
    boundaryHint: parseBoundaryHint(
      frontMatter.boundary_hint ?? frontMatter.boundary,
    ),
    branch: optionalString(frontMatter.branch),
    executorKind: parseExecutorKind(
      frontMatter.executor_kind ?? frontMatter.executor,
    ),
    processedAt: optionalString(
      frontMatter.airlock_processed_at ?? frontMatter.processed_at,
    ),
    repo: optionalString(frontMatter.repo),
    source: optionalString(frontMatter.source),
    taskKind: parseAmbientTaskKindHint(
      frontMatter.task_kind ??
        frontMatter.kind ??
        frontMatter.airlock_kind ??
        frontMatter.harness,
    ),
    title: optionalString(frontMatter.title),
  };
}

function buildObsidianInboxEntry(
  body: string,
  hints: ObsidianInboxNoteHints,
): InboxEntry {
  const raw = body.trim() || hints.title || "Untitled inbox note";
  return {
    description: raw,
    repo: hints.repo,
    raw,
  };
}

function parseBoundaryHint(value: unknown): Boundary | undefined {
  if (typeof value !== "string") return undefined;
  const parsed = boundarySchema.safeParse(value);
  return parsed.success ? parsed.data : "ambiguous";
}

function parseExecutorKind(value: unknown): ExecutorKind | undefined {
  if (typeof value !== "string") return undefined;
  const parsed = executorKindSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function optionalString(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function extractBodyAfterFrontMatter(content: string): string {
  const match = content.match(/^---\n[\s\S]*?\n---\n?([\s\S]*)$/);
  return match ? match[1] : content;
}

async function readStableTextFile(
  filePath: string,
  stableReadMs: number,
): Promise<string> {
  const before = await stat(filePath);
  await new Promise((resolve) => setTimeout(resolve, stableReadMs));
  const after = await stat(filePath);
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
    throw new Error("inbox note changed during stable read window");
  }
  return readFile(filePath, "utf-8");
}
