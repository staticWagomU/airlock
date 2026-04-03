import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const memoryTierSchema = z.enum(["short_term", "long_term"]);
export type MemoryTier = z.infer<typeof memoryTierSchema>;

export const shortTermMemoryKindSchema = z.enum([
  "event_context",
  "communication_context",
  "task_context",
  "code_context",
]);
export type ShortTermMemoryKind = z.infer<typeof shortTermMemoryKindSchema>;

export const longTermMemoryKindSchema = z.enum([
  "person_role_fact",
  "meeting_fact",
  "project_fact",
  "preference_fact",
  "rule_fact",
]);
export type LongTermMemoryKind = z.infer<typeof longTermMemoryKindSchema>;

export const shortTermMemoryEntrySchema = z.object({
  id: z.string().min(1),
  boundary: boundarySchema,
  kind: shortTermMemoryKindSchema,
  content: z.string().min(1),
  sourceRefs: z.array(z.string()).default([]),
  taskId: z.string().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});
export type ShortTermMemoryEntry = z.infer<typeof shortTermMemoryEntrySchema>;

export const longTermMemoryEntrySchema = z.object({
  id: z.string().min(1),
  boundary: boundarySchema,
  kind: longTermMemoryKindSchema,
  fact: z.string().min(1),
  sourceRefs: z.array(z.string()).default([]),
  observedCount: z.number().int().nonnegative().default(1),
  promotedFrom: z.array(z.string()).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type LongTermMemoryEntry = z.infer<typeof longTermMemoryEntrySchema>;

export const taskMemoryRefsSchema = z.object({
  shortTerm: z.array(z.string()).default([]),
  longTerm: z.array(z.string()).default([]),
});
export type TaskMemoryRefs = z.infer<typeof taskMemoryRefsSchema>;

