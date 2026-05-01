import type { AmbientTask, AmbientTaskKind, Boundary } from "@airlock/shared";
import {
  inferAmbientTaskKindFromText,
  stripAmbientTaskKindTags,
} from "@airlock/shared";

export interface CaptureTextOptions {
  boundary: Boundary;
  taskKind?: AmbientTaskKind;
  sourceIdPrefix?: string;
  capturedAt?: string;
}

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function stripBoundaryTags(line: string): string {
  return line
    .replace(/@work\b/gi, "")
    .replace(/@private\b/gi, "")
    .replace(/@ambiguous\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferBoundaryFromText(line: string): Boundary | null {
  if (/@work\b/i.test(line)) return "work";
  if (/@private\b/i.test(line)) return "private";
  if (/@ambiguous\b/i.test(line)) return "ambiguous";
  return null;
}

export function splitCaptureText(input: string): string[] {
  return input
    .split(/\r?\n/)
    .map((line) => normalizeLine(line))
    .filter((line) => line.length > 0);
}

export function createAmbientTaskFromText(
  text: string,
  options: CaptureTextOptions,
): AmbientTask {
  const normalized = normalizeLine(
    stripAmbientTaskKindTags(stripBoundaryTags(text)),
  );
  const now = options.capturedAt ?? new Date().toISOString();
  const title =
    normalized.length > 80 ? `${normalized.slice(0, 77)}...` : normalized;
  const sourceIdPrefix = options.sourceIdPrefix ?? "text";
  const idSuffix = Math.random().toString(36).slice(2, 10);

  return {
    id: `ambient-${idSuffix}`,
    kind: inferAmbientTaskKindFromText(text, options.taskKind),
    boundary: options.boundary,
    source: {
      kind: "todo_text",
      sourceId: `${sourceIdPrefix}:${idSuffix}`,
      capturedAt: now,
    },
    original: {
      text: normalized,
      title,
    },
    state: {
      kind: "new",
      approvalStatus:
        options.boundary === "ambiguous" ? "needs_review" : "auto",
    },
    enrichment: {
      summary: normalized,
      nextActions: [],
      relatedLinks: [],
      confidence: options.boundary === "ambiguous" ? 0.4 : 0.6,
      generatedAt: now,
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
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function ingestCaptureText(
  input: string,
  options: CaptureTextOptions,
): AmbientTask[] {
  return splitCaptureText(input).map((line) => {
    const inferredBoundary = inferBoundaryFromText(line);
    return createAmbientTaskFromText(line, {
      ...options,
      boundary: inferredBoundary ?? options.boundary,
    });
  });
}
