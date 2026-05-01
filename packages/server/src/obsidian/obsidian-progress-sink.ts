import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import type {
  ArtifactAddedEvent,
  BlockerSetEvent,
  ExecutorKind,
  PlanUpdatedEvent,
  ProgressAppendedEvent,
  ProgressEvent,
  ProgressSink,
  ValidationUpdatedEvent,
} from "@airlock/shared";

const RUN_SECTION_ORDER = [
  "Task",
  "Plan",
  "Progress",
  "Validation",
  "Artifacts",
  "Harness",
  "Blockers",
] as const;

type RunSection = (typeof RUN_SECTION_ORDER)[number];

export type ObsidianRunContext = {
  repo?: string;
  executor?: string;
  source?: string;
  issue?: string | number;
  taskText?: string;
  harness?: boolean;
  harnessReasons?: string[];
  smokeTest?: string;
  rollbackNote?: string;
  reviewerRequirement?: string;
};

export type ResolveObsidianRunContext = (
  event: ProgressEvent,
) => ObsidianRunContext | Promise<ObsidianRunContext | undefined> | undefined;

export type ObsidianProgressSinkOptions = {
  vaultPath: string;
  runsDir?: string;
  debounceMs?: number;
  resolveRunContext?: ResolveObsidianRunContext;
};

type NoteParts = {
  frontMatter: Record<string, string>;
  body: string;
};

type ScheduledWrite = {
  timer: NodeJS.Timeout;
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
  events: ProgressEvent[];
};

export class ObsidianProgressSink implements ProgressSink {
  private readonly vaultPath: string;
  private readonly runsDir: string;
  private readonly debounceMs: number;
  private readonly resolveRunContext?: ResolveObsidianRunContext;
  private readonly tails = new Map<string, Promise<void>>();
  private readonly scheduled = new Map<string, ScheduledWrite>();

  constructor(options: ObsidianProgressSinkOptions) {
    this.vaultPath = resolve(options.vaultPath);
    this.runsDir = ensureRelativeRunsDir(options.runsDir ?? "Agent/Runs");
    this.debounceMs = options.debounceMs ?? 0;
    this.resolveRunContext = options.resolveRunContext;
  }

  async emit(event: ProgressEvent): Promise<void> {
    if (this.debounceMs <= 0) {
      return this.enqueue(event);
    }

    const existing = this.scheduled.get(event.runId);
    if (existing) {
      existing.events.push(event);
      clearTimeout(existing.timer);
      existing.timer = setTimeout(() => {
        this.scheduled.delete(event.runId);
        this.flushScheduled(existing.events)
          .then(existing.resolve)
          .catch(existing.reject);
      }, this.debounceMs);
      return existing.promise;
    }

    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((innerResolve, innerReject) => {
      resolve = innerResolve;
      reject = innerReject;
    });
    const scheduled: ScheduledWrite = {
      events: [event],
      promise,
      reject,
      resolve,
      timer: setTimeout(() => {
        this.scheduled.delete(event.runId);
        this.flushScheduled(scheduled.events).then(resolve).catch(reject);
      }, this.debounceMs),
    };
    this.scheduled.set(event.runId, scheduled);
    return promise;
  }

  notePathForRun(runId: string): string {
    const baseName = runId.startsWith("run_") ? runId : `run_${runId}`;
    return resolveInsideVault(
      this.vaultPath,
      this.runsDir,
      `${sanitizeFileBaseName(baseName)}.md`,
    );
  }

  async rebuildRun(
    events: ProgressEvent[],
    context: ObsidianRunContext = {},
  ): Promise<void> {
    if (events.length === 0) return;

    const [firstEvent] = events;
    const notePath = this.notePathForRun(firstEvent.runId);
    const existing = await this.readOrCreateNote(notePath, firstEvent, context);
    let note = resetProjectionSections(existing, context);
    for (const event of events) {
      note = applyEventToNote(note, event, context);
    }
    await writeFileAtomic(notePath, renderNote(note));
  }

  private enqueue(event: ProgressEvent): Promise<void> {
    const previous = this.tails.get(event.runId) ?? Promise.resolve();
    const next = previous.then(() => this.writeEvent(event));
    this.tails.set(
      event.runId,
      next.catch(() => {
        // Keep the queue usable after a failed write.
      }),
    );
    return next;
  }

  private async flushScheduled(events: ProgressEvent[]): Promise<void> {
    for (const event of events) {
      await this.enqueue(event);
    }
  }

  private async writeEvent(event: ProgressEvent): Promise<void> {
    const context = (await this.resolveRunContext?.(event)) ?? {};
    const notePath = this.notePathForRun(event.runId);
    const note = await this.readOrCreateNote(notePath, event, context);
    const updated = applyEventToNote(note, event, context);
    await writeFileAtomic(notePath, renderNote(updated));
  }

  private async readOrCreateNote(
    notePath: string,
    event: ProgressEvent,
    context: ObsidianRunContext,
  ): Promise<NoteParts> {
    try {
      return parseNote(await readFile(notePath, "utf8"));
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }

    await mkdir(dirname(notePath), { recursive: true });
    return createSkeletonNote(event, context);
  }
}

function applyEventToNote(
  note: NoteParts,
  event: ProgressEvent,
  context: ObsidianRunContext,
): NoteParts {
  const frontMatter = {
    ...note.frontMatter,
    ...frontMatterForEvent(event, context),
  };

  switch (event.type) {
    case "runStarted":
      return {
        frontMatter,
        body: ensureSections(note.body, context),
      };
    case "planUpdated":
      return {
        frontMatter,
        body: replaceSection(note.body, "Plan", renderPlan(event)),
      };
    case "progressAppended":
      return {
        frontMatter,
        body: appendSection(note.body, "Progress", renderProgressEntry(event)),
      };
    case "validationUpdated":
      return {
        frontMatter,
        body: replaceSection(note.body, "Validation", renderValidation(event)),
      };
    case "artifactAdded":
      return {
        frontMatter,
        body: appendSection(note.body, "Artifacts", renderArtifact(event)),
      };
    case "blockerSet":
      return {
        frontMatter,
        body: replaceSection(note.body, "Blockers", renderBlockers(event)),
      };
    case "runFinished":
      return {
        frontMatter,
        body: event.reason
          ? appendSection(note.body, "Blockers", `- ${event.reason}`)
          : note.body,
      };
  }
}

function createSkeletonNote(
  event: ProgressEvent,
  context: ObsidianRunContext,
): NoteParts {
  return {
    frontMatter: frontMatterForEvent(event, context),
    body: renderSkeletonBody(context),
  };
}

function resetProjectionSections(
  note: NoteParts,
  context: ObsidianRunContext,
): NoteParts {
  let body = ensureSections(note.body, context);
  body = replaceSection(body, "Plan", "");
  body = replaceSection(body, "Progress", "");
  body = replaceSection(body, "Validation", "");
  body = replaceSection(body, "Artifacts", "");
  body = replaceSection(body, "Harness", renderHarness(context));
  body = replaceSection(body, "Blockers", "なし");
  return { ...note, body };
}

function frontMatterForEvent(
  event: ProgressEvent,
  context: ObsidianRunContext,
): Record<string, string> {
  const status = statusForEvent(event);
  const values: Record<string, string | number | undefined> = {
    run_id: event.runId,
    task_id: event.taskId,
    repo: context.repo,
    status,
    executor: executorForEvent(event, context),
    source: context.source,
    issue: context.issue,
    harness: context.harness ? "true" : undefined,
    branch: "branch" in event ? event.branch : undefined,
    started_at: event.type === "runStarted" ? event.emittedAt : undefined,
    updated_at: event.emittedAt,
  };

  return Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );
}

function statusForEvent(event: ProgressEvent): string | undefined {
  if (event.type === "runStarted") return "running";
  if (event.type === "runFinished") return event.finalState;
  if (event.type === "blockerSet" && event.blockers.length > 0)
    return "blocked";
  if (event.type === "blockerSet") return "running";
  return undefined;
}

function executorForEvent(
  event: ProgressEvent,
  context: ObsidianRunContext,
): string | undefined {
  if (context.executor) return context.executor;
  if (event.type === "runStarted")
    return formatExecutorKind(event.executorKind);
  return undefined;
}

function formatExecutorKind(kind: ExecutorKind): string {
  return kind;
}

function renderSkeletonBody(context: ObsidianRunContext): string {
  return [
    "# Task",
    "",
    context.taskText ?? "",
    "",
    "# Plan",
    "",
    "# Progress",
    "",
    "# Validation",
    "",
    "# Artifacts",
    "",
    "# Harness",
    "",
    renderHarness(context),
    "",
    "# Blockers",
    "",
    "なし",
    "",
  ].join("\n");
}

function ensureSections(
  body: string,
  context: ObsidianRunContext = {},
): string {
  let next = body.trimEnd();
  for (const section of RUN_SECTION_ORDER) {
    if (!hasSection(next, section)) {
      const content =
        section === "Task"
          ? (context.taskText ?? "")
          : defaultSection(section, context);
      next = appendRawSection(next, section, content);
    }
  }
  return `${next}\n`;
}

function defaultSection(
  section: RunSection,
  context: ObsidianRunContext,
): string {
  if (section === "Blockers") return "なし";
  if (section === "Harness") return renderHarness(context);
  return "";
}

function renderPlan(event: PlanUpdatedEvent): string {
  if (event.items.length === 0) return "";
  return event.items
    .map((item) => `- [${item.checked ? "x" : " "}] ${item.text}`)
    .join("\n");
}

function renderProgressEntry(event: ProgressAppendedEvent): string {
  return [
    `## ${formatHourMinute(event.entry.timestamp)}`,
    event.entry.text,
  ].join("\n");
}

function renderValidation(event: ValidationUpdatedEvent): string {
  if (event.items.length === 0) return "";
  return event.items
    .map(
      (item) =>
        `- [${item.status === "passed" ? "x" : " "}] ${item.name} (${item.status})`,
    )
    .join("\n");
}

function renderArtifact(event: ArtifactAddedEvent): string {
  const label = event.label ? `${event.label}: ` : "";
  return `- ${artifactLabel(event.kind)}: ${label}${event.ref}`;
}

function renderHarness(context: ObsidianRunContext): string {
  if (!context.harness) return "";

  const lines = [
    `- reviewer_requirement: ${context.reviewerRequirement ?? "needs_review_before_terminal"}`,
    `- smoke_test: ${context.smokeTest ?? "required before completion"}`,
    `- rollback_note: ${context.rollbackNote ?? "required before merge"}`,
  ];
  for (const reason of context.harnessReasons ?? []) {
    lines.push(`- reason: ${reason}`);
  }
  return lines.join("\n");
}

function artifactLabel(kind: ArtifactAddedEvent["kind"]): string {
  switch (kind) {
    case "pr":
      return "PR";
    case "log":
      return "Log";
    case "workspace":
      return "Workspace";
    case "other":
      return "Other";
  }
}

function renderBlockers(event: BlockerSetEvent): string {
  if (event.blockers.length === 0) return "なし";
  return event.blockers.map((blocker) => `- ${blocker}`).join("\n");
}

function formatHourMinute(timestamp: string): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function parseNote(markdown: string): NoteParts {
  if (!markdown.startsWith("---\n")) {
    return { frontMatter: {}, body: markdown };
  }

  const end = markdown.indexOf("\n---", 4);
  if (end === -1) {
    return { frontMatter: {}, body: markdown };
  }

  const yaml = markdown.slice(4, end);
  const bodyStart = markdown.indexOf("\n", end + 4);
  const body = bodyStart === -1 ? "" : markdown.slice(bodyStart + 1);
  return { frontMatter: parseFrontMatter(yaml), body };
}

function parseFrontMatter(yaml: string): Record<string, string> {
  const entries: [string, string][] = [];
  for (const line of yaml.split("\n")) {
    if (line.trim() === "") continue;
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    entries.push([key, unquoteFrontMatterValue(value)]);
  }
  return Object.fromEntries(entries);
}

function renderNote(note: NoteParts): string {
  return `---\n${renderFrontMatter(note.frontMatter)}---\n\n${note.body.trimEnd()}\n`;
}

function renderFrontMatter(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([key, value]) => `${key}: ${quoteFrontMatterValue(value)}\n`)
    .join("");
}

function quoteFrontMatterValue(value: string): string {
  if (/^[A-Za-z0-9_./:@+-]+$/.test(value)) return value;
  return JSON.stringify(value);
}

function unquoteFrontMatterValue(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  return value;
}

function hasSection(body: string, section: RunSection): boolean {
  return new RegExp(`^# ${escapeRegExp(section)}\\s*$`, "m").test(body);
}

function replaceSection(
  body: string,
  section: RunSection,
  content: string,
): string {
  const ensured = ensureSections(body);
  const range = sectionRange(ensured, section);
  const replacement = `# ${section}\n\n${content.trimEnd()}\n\n`;
  return `${ensured.slice(0, range.start)}${replacement}${ensured
    .slice(range.end)
    .trimStart()}`;
}

function appendSection(
  body: string,
  section: RunSection,
  content: string,
): string {
  const ensured = ensureSections(body);
  const range = sectionRange(ensured, section);
  const current = ensured.slice(range.contentStart, range.end).trimEnd();
  const nextContent = [current, content.trimEnd()].filter(Boolean).join("\n\n");
  const replacement = `# ${section}\n\n${nextContent}\n\n`;
  return `${ensured.slice(0, range.start)}${replacement}${ensured
    .slice(range.end)
    .trimStart()}`;
}

function appendRawSection(
  body: string,
  section: RunSection,
  content: string,
): string {
  const prefix = body.trimEnd();
  return `${prefix}${prefix ? "\n\n" : ""}# ${section}\n\n${content.trimEnd()}\n`;
}

function sectionRange(
  body: string,
  section: RunSection,
): {
  start: number;
  contentStart: number;
  end: number;
} {
  const startMatch = new RegExp(`^# ${escapeRegExp(section)}\\s*$`, "m").exec(
    body,
  );
  if (!startMatch) {
    throw new Error(`missing section: ${section}`);
  }

  const start = startMatch.index;
  const contentStart = start + startMatch[0].length + 1;
  const rest = body.slice(contentStart);
  const nextMatch = /^# [^\n]+\s*$/m.exec(rest);
  const end = nextMatch ? contentStart + nextMatch.index : body.length;
  return { contentStart, end, start };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ensureRelativeRunsDir(runsDir: string): string {
  if (isAbsolute(runsDir)) {
    throw new Error("Obsidian runsDir must be relative to vaultPath");
  }
  return runsDir;
}

function resolveInsideVault(
  vaultPath: string,
  runsDir: string,
  fileName: string,
): string {
  const resolved = resolve(vaultPath, runsDir, fileName);
  const rel = relative(vaultPath, resolved);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error("Obsidian run note path escaped vaultPath");
  }
  return resolved;
}

function sanitizeFileBaseName(value: string): string {
  const sanitized = value
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
  return sanitized || "run";
}

async function writeFileAtomic(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tempPath = `${path}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tempPath, content);
  await rename(tempPath, path);
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
