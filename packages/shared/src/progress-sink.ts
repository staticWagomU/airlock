import { z } from "zod";
import { executorKindSchema } from "./executor.js";
import { runStateSchema } from "./run-state.js";

// 設計 §7 の Run Note section と §8 の run lifecycle に対応する
// progress event。Obsidian / GitHub Issue / 内部 store のどこに落とすかは
// 実装側 (ProgressSink 実装) に閉じ、本契約は型のみ。
//
// 注意: audit-log.ts (task-level governance: approve / reject 等) と
// 責務軸が直交する。Progress は run-level の execution journal で、
// "誰が決めたか" ではなく "実行中に何が起きたか" を記録する。

const progressEventBase = z.object({
  runId: z.string().min(1),
  taskId: z.string().min(1),
  emittedAt: z.string().datetime(),
});

export const runStartedEventSchema = progressEventBase.extend({
  type: z.literal("runStarted"),
  executorKind: executorKindSchema,
  branch: z.string().min(1).optional(),
});
export type RunStartedEvent = z.infer<typeof runStartedEventSchema>;

export const planItemSchema = z.object({
  text: z.string().min(1),
  checked: z.boolean(),
});
export type PlanItem = z.infer<typeof planItemSchema>;

export const planUpdatedEventSchema = progressEventBase.extend({
  type: z.literal("planUpdated"),
  items: z.array(planItemSchema),
});
export type PlanUpdatedEvent = z.infer<typeof planUpdatedEventSchema>;

export const progressEntrySchema = z.object({
  timestamp: z.string().datetime(),
  text: z.string().min(1),
});
export type ProgressEntry = z.infer<typeof progressEntrySchema>;

export const progressAppendedEventSchema = progressEventBase.extend({
  type: z.literal("progressAppended"),
  entry: progressEntrySchema,
});
export type ProgressAppendedEvent = z.infer<typeof progressAppendedEventSchema>;

export const validationStatusSchema = z.enum(["pending", "passed", "failed"]);
export type ValidationStatus = z.infer<typeof validationStatusSchema>;

export const validationItemSchema = z.object({
  name: z.string().min(1),
  status: validationStatusSchema,
});
export type ValidationItem = z.infer<typeof validationItemSchema>;

export const validationUpdatedEventSchema = progressEventBase.extend({
  type: z.literal("validationUpdated"),
  items: z.array(validationItemSchema),
});
export type ValidationUpdatedEvent = z.infer<
  typeof validationUpdatedEventSchema
>;

export const artifactKindSchema = z.enum(["pr", "log", "workspace", "other"]);
export type ArtifactKind = z.infer<typeof artifactKindSchema>;

export const artifactAddedEventSchema = progressEventBase.extend({
  type: z.literal("artifactAdded"),
  kind: artifactKindSchema,
  ref: z.string().min(1),
  label: z.string().min(1).optional(),
});
export type ArtifactAddedEvent = z.infer<typeof artifactAddedEventSchema>;

export const blockerSetEventSchema = progressEventBase.extend({
  type: z.literal("blockerSet"),
  // 空配列 = blocker を解除する明示的シグナル。
  blockers: z.array(z.string().min(1)),
});
export type BlockerSetEvent = z.infer<typeof blockerSetEventSchema>;

// runFinished は terminal state に入った瞬間を表す。
// finalState は done / cancelled / blocked のいずれか
// (RUN_STATES の TERMINAL_RUN_STATES と同じ集合)。
export const finalRunStateSchema = runStateSchema.extract([
  "done",
  "cancelled",
  "blocked",
]);
export type FinalRunState = z.infer<typeof finalRunStateSchema>;

export const runFinishedEventSchema = progressEventBase.extend({
  type: z.literal("runFinished"),
  finalState: finalRunStateSchema,
  reason: z.string().min(1).optional(),
});
export type RunFinishedEvent = z.infer<typeof runFinishedEventSchema>;

export const progressEventSchema = z.discriminatedUnion("type", [
  runStartedEventSchema,
  planUpdatedEventSchema,
  progressAppendedEventSchema,
  validationUpdatedEventSchema,
  artifactAddedEventSchema,
  blockerSetEventSchema,
  runFinishedEventSchema,
]);
export type ProgressEvent = z.infer<typeof progressEventSchema>;

// ProgressSink は Obsidian / GitHub Issue / 内部 store への projection
// 抽象。最小契約のみ。実装は Step 2 で ObsidianProgressSink を追加予定。
export interface ProgressSink {
  emit(event: ProgressEvent): Promise<void>;
}
