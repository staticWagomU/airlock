import { createHash, randomUUID } from "node:crypto";
import type {
  AmbientIntakeEvent,
  AmbientTask,
  AmbientTaskKind,
  AmbientTaskSourceKind,
  Boundary,
  InboxEntry,
} from "@airlock/shared";
import {
  type AmbientRoutingDecision,
  inferAmbientTaskKindFromText,
  routeAmbientInput,
  stripAmbientTaskKindTags,
} from "@airlock/shared";

function stripBoundaryTags(text: string): string {
  return text
    .replace(/@work\b/gi, "")
    .replace(/@private\b/gi, "")
    .replace(/@ambiguous\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function summarizeText(text: string): string {
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

function confidenceToScore(confidence: AmbientRoutingDecision["confidence"]) {
  switch (confidence) {
    case "high":
      return 0.95;
    case "medium":
      return 0.7;
    case "low":
    default:
      return 0.4;
  }
}

function stableTaskId(raw: string): string {
  const digest = createHash("sha256").update(raw).digest("hex").slice(0, 12);
  return `ambient-${digest}`;
}

export interface AmbientTaskIngestOptions {
  boundaryHint?: Boundary;
  connector?: AmbientTaskSourceKind;
  accountId?: string;
  workspaceId?: string;
  sourceIdPrefix?: string;
  taskKind?: AmbientTaskKind;
  capturedAt?: string;
}

export interface AmbientTaskIngestResult {
  task: AmbientTask;
  routing: AmbientRoutingDecision;
}

export function createAmbientIntakeEventFromInboxEntry(
  entry: InboxEntry,
  options: AmbientTaskIngestOptions = {},
): AmbientIntakeEvent {
  return {
    rawText: entry.raw,
    description: entry.description,
    sourceKind: options.connector ?? "todo_text",
    sourceRef: options.sourceIdPrefix,
    accountId: options.accountId,
    workspaceId: options.workspaceId,
    boundaryHint: options.boundaryHint,
    taskKind: options.taskKind,
    capturedAt: options.capturedAt ?? new Date().toISOString(),
  };
}

export function ingestAmbientTaskFromIntakeEvent(
  event: AmbientIntakeEvent,
): AmbientTaskIngestResult {
  const routing = routeAmbientInput({
    rawText: event.rawText,
    connector: event.sourceKind,
    accountId: event.accountId,
    workspaceId: event.workspaceId,
    boundaryHint: event.boundaryHint,
  });
  const now = event.capturedAt;
  const normalizedText = stripAmbientTaskKindTags(
    stripBoundaryTags(event.description || event.rawText),
  );
  const sourceIdPrefix = event.sourceRef ?? "intake";
  const taskId = stableTaskId(
    event.rawText || `${normalizedText}:${randomUUID()}`,
  );
  const title = summarizeText(normalizedText);
  const needsReview = routing.boundary === "ambiguous";
  const sourceKind: AmbientTaskSourceKind = event.sourceKind;

  return {
    routing,
    task: {
      id: taskId,
      kind: inferAmbientTaskKindFromText(
        event.description || event.rawText,
        event.taskKind,
      ),
      boundary: routing.boundary,
      source: {
        kind: sourceKind,
        sourceId: `${sourceIdPrefix}:${taskId}`,
        capturedAt: now,
      },
      original: {
        text: normalizedText,
        title,
        rawPayloadRef: event.rawText,
      },
      state: {
        kind: needsReview ? "awaiting_review" : "new",
        approvalStatus: needsReview ? "needs_review" : "auto",
      },
      enrichment: {
        summary: normalizedText,
        nextActions: [],
        relatedLinks: [],
        confidence: confidenceToScore(routing.confidence),
        generatedAt: now,
      },
      evidence: [
        {
          sourceKind,
          sourceRef: event.rawText,
          excerpt: normalizedText,
          rationale: routing.rationale,
        },
      ],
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
    },
  };
}

export function ingestAmbientTaskFromInboxEntry(
  entry: InboxEntry,
  options: AmbientTaskIngestOptions = {},
): AmbientTaskIngestResult {
  return ingestAmbientTaskFromIntakeEvent(
    createAmbientIntakeEventFromInboxEntry(entry, options),
  );
}

export function ingestAmbientTasksFromText(
  input: string,
  options: AmbientTaskIngestOptions = {},
): AmbientTaskIngestResult[] {
  return input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) =>
      ingestAmbientTaskFromIntakeEvent({
        rawText: line,
        description: line,
        sourceKind: options.connector ?? "todo_text",
        sourceRef: options.sourceIdPrefix,
        accountId: options.accountId,
        workspaceId: options.workspaceId,
        boundaryHint: options.boundaryHint,
        taskKind: options.taskKind,
        capturedAt: options.capturedAt ?? new Date().toISOString(),
      }),
    );
}

export class AmbientRouter {
  ingestInboxEntry(
    entry: InboxEntry,
    options: AmbientTaskIngestOptions = {},
  ): AmbientTaskIngestResult {
    return ingestAmbientTaskFromInboxEntry(entry, options);
  }

  ingestEvent(event: AmbientIntakeEvent): AmbientTaskIngestResult {
    return ingestAmbientTaskFromIntakeEvent(event);
  }
}
