import { z } from "zod";
import { taskApprovalStatusSchema } from "./ambient-policy.js";
import { taskMemoryRefsSchema } from "./ambient-memory.js";
import { boundarySchema } from "./boundary.js";
import { connectorKindSchema } from "./connector-capability.js";

export const ambientTaskSourceKindSchema = z.enum([
  "todo_text",
  "slack",
  "email",
  "calendar",
  "line_works",
  "manual",
]);
export type AmbientTaskSourceKind = z.infer<typeof ambientTaskSourceKindSchema>;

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
export type TaskEvidenceSourceKind = z.infer<typeof taskEvidenceSourceKindSchema>;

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
  boundary: boundarySchema,
  source: ambientTaskSourceSchema,
  original: ambientTaskOriginalSchema,
  state: ambientTaskStateSchema,
  enrichment: taskEnrichmentSchema,
  evidence: z.array(taskEvidenceSchema).default([]),
  memoryRefs: taskMemoryRefsSchema,
  dispatch: taskDispatchSchema,
  audit: taskAuditSchema,
});
export type AmbientTask = z.infer<typeof ambientTaskSchema>;

