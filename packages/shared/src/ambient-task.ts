import { z } from "zod";
import { taskMemoryRefsSchema } from "./ambient-memory.js";
import { taskApprovalStatusSchema } from "./ambient-policy.js";
import { boundarySchema } from "./boundary.js";
import { connectorKindSchema } from "./connector-capability.js";
import { taskClassificationSchema } from "./task-classification.js";
import type { ExecutionTarget } from "./task-packet.js";

export const ambientTaskSourceKindSchema = z.enum([
  "todo_text",
  "slack",
  "email",
  "calendar",
  "line_works",
  "github",
  "manual",
]);
export type AmbientTaskSourceKind = z.infer<typeof ambientTaskSourceKindSchema>;

export const AMBIENT_TASK_KINDS = ["coding", "harness"] as const;
export const ambientTaskKindSchema = z.enum(AMBIENT_TASK_KINDS);
export type AmbientTaskKind = z.infer<typeof ambientTaskKindSchema>;

const TASK_KIND_TAGS = ["@coding", "@harness", "agent:harness"] as const;

export const ambientTaskStateKindSchema = z.enum([
  "new",
  "enriched",
  "awaiting_review",
  "dispatched",
  "completed",
  "cancelled",
]);
export type AmbientTaskStateKind = z.infer<typeof ambientTaskStateKindSchema>;

export const dispatchPreferenceSchema = z.enum(["local", "remote", "none"]);
export type DispatchPreference = z.infer<typeof dispatchPreferenceSchema>;

export const taskEvidenceSourceKindSchema = z.union([
  ambientTaskSourceKindSchema,
  connectorKindSchema,
]);
export type TaskEvidenceSourceKind = z.infer<
  typeof taskEvidenceSourceKindSchema
>;

export const ambientTaskSourceSchema = z.object({
  kind: ambientTaskSourceKindSchema,
  sourceId: z.string().min(1),
  capturedAt: z.string().datetime(),
});
export type AmbientTaskSource = z.infer<typeof ambientTaskSourceSchema>;

export const ambientTaskOriginalSchema = z.object({
  text: z.string().min(1),
  title: z.string().min(1).optional(),
  rawPayloadRef: z.string().min(1).optional(),
});
export type AmbientTaskOriginal = z.infer<typeof ambientTaskOriginalSchema>;

export const ambientTaskStateSchema = z.object({
  kind: ambientTaskStateKindSchema,
  approvalStatus: taskApprovalStatusSchema,
});
export type AmbientTaskState = z.infer<typeof ambientTaskStateSchema>;

export const taskEnrichmentSchema = z.object({
  summary: z.string().optional(),
  goal: z.string().optional(),
  dueDateCandidate: z.string().datetime().optional(),
  nextActions: z.array(z.string()).default([]),
  relatedLinks: z.array(z.string().url()).default([]),
  replyDraft: z.string().optional(),
  researchMemo: z.string().optional(),
  confidence: z.number().min(0).max(1),
  generatedAt: z.string().datetime().optional(),
});
export type TaskEnrichment = z.infer<typeof taskEnrichmentSchema>;

export const taskEvidenceSchema = z.object({
  sourceKind: taskEvidenceSourceKindSchema,
  sourceRef: z.string().min(1),
  excerpt: z.string().optional(),
  rationale: z.string().min(1),
});
export type TaskEvidence = z.infer<typeof taskEvidenceSchema>;

export const taskDispatchSchema = z.object({
  preferredExecution: dispatchPreferenceSchema,
  localJobId: z.string().optional(),
  remoteJobId: z.string().optional(),
});
export type TaskDispatch = z.infer<typeof taskDispatchSchema>;

export const taskAuditSchema = z.object({
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type TaskAudit = z.infer<typeof taskAuditSchema>;

export const ambientTaskSchema = z.object({
  id: z.string().min(1),
  kind: ambientTaskKindSchema.default("coding"),
  boundary: boundarySchema,
  source: ambientTaskSourceSchema,
  original: ambientTaskOriginalSchema,
  state: ambientTaskStateSchema,
  enrichment: taskEnrichmentSchema,
  evidence: z.array(taskEvidenceSchema).default([]),
  memoryRefs: taskMemoryRefsSchema,
  dispatch: taskDispatchSchema,
  classification: taskClassificationSchema.optional(),
  audit: taskAuditSchema,
});
export type AmbientTask = z.infer<typeof ambientTaskSchema>;

const CODE_KEYWORDS = [
  "code",
  "coding",
  "コード",
  "修正",
  "実装",
  "調査",
  "検証",
  "implement",
  "fix",
  "bug",
  "refactor",
  "test",
  "debug",
  "build",
  "dependency",
  "repository",
  "repo",
  "branch",
  "pull request",
  "pr",
  "ci",
  "migration",
  "script",
];

const DRAFT_KEYWORDS = [
  "reply",
  "返信",
  "draft",
  "下書き",
  "summary",
  "要約",
  "memo",
  "note",
  "整理",
];

function collectTaskSignals(
  task: Pick<AmbientTask, "original" | "enrichment" | "evidence">,
) {
  return [
    task.original.text,
    task.original.title ?? "",
    task.enrichment.summary ?? "",
    task.enrichment.goal ?? "",
    task.enrichment.replyDraft ?? "",
    task.enrichment.researchMemo ?? "",
    ...task.evidence.flatMap((entry) => [
      entry.excerpt ?? "",
      entry.rationale,
      entry.sourceRef,
    ]),
  ]
    .join(" ")
    .toLowerCase();
}

function hasAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => text.includes(keyword));
}

function isTaskReadyForDispatch(task: AmbientTask): boolean {
  return (
    task.boundary !== "ambiguous" &&
    task.state.kind !== "new" &&
    task.state.kind !== "awaiting_review" &&
    task.state.kind !== "cancelled" &&
    task.state.kind !== "completed" &&
    task.state.approvalStatus !== "forbidden"
  );
}

// 永続化された task は `JSON.parse(...) as AmbientTask` で読まれるため、
// schema の `.default("coding")` が適用されない。kind の canonical 化を
// 守るため、read 経路で undefined を埋める。legacy data の互換のために
// kind は optional 入力として受ける。
export function normalizeAmbientTask(
  raw: Omit<AmbientTask, "kind"> & { kind?: AmbientTaskKind },
): AmbientTask {
  return raw.kind ? (raw as AmbientTask) : { ...raw, kind: "coding" };
}

export function parseAmbientTaskKindHint(
  value: unknown,
): AmbientTaskKind | undefined {
  if (typeof value === "boolean") return value ? "harness" : undefined;
  if (typeof value !== "string") return undefined;

  const normalized = value.trim().toLowerCase();
  if (normalized === "coding") return "coding";
  if (
    normalized === "harness" ||
    normalized === "agent:harness" ||
    normalized === "airlock-harness"
  ) {
    return "harness";
  }
  return undefined;
}

export function inferAmbientTaskKindFromText(
  text: string,
  explicitHint?: unknown,
): AmbientTaskKind {
  const explicit = parseAmbientTaskKindHint(explicitHint);
  if (explicit) return explicit;

  const normalized = text.toLowerCase();
  if (/(^|\s)(@harness|agent:harness)(\s|$)/i.test(normalized)) {
    return "harness";
  }
  return "coding";
}

export function stripAmbientTaskKindTags(text: string): string {
  return TASK_KIND_TAGS.reduce(
    (next, tag) => next.replace(new RegExp(escapeRegExp(tag), "gi"), ""),
    text,
  )
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function deriveAmbientTaskDispatchPreference(
  task: AmbientTask,
): DispatchPreference {
  if (!isTaskReadyForDispatch(task)) {
    return "none";
  }

  if (task.dispatch.preferredExecution !== "none") {
    return task.dispatch.preferredExecution;
  }

  const text = collectTaskSignals(task);
  const codeSignal = hasAnyKeyword(text, CODE_KEYWORDS);
  const draftSignal = hasAnyKeyword(text, DRAFT_KEYWORDS);
  const isLongTask =
    text.length > 220 || task.enrichment.nextActions.length > 2;

  if (codeSignal) {
    return isLongTask ? "remote" : "local";
  }

  if (draftSignal) {
    return "local";
  }

  return task.enrichment.confidence >= 0.7 ? "local" : "none";
}

export function deriveAmbientTaskExecutionTarget(
  task: AmbientTask,
): ExecutionTarget {
  const preference = deriveAmbientTaskDispatchPreference(task);
  if (preference === "remote") return "remote";
  return "local";
}
