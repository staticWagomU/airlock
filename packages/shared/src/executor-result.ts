import { z } from "zod";
import { boundarySchema } from "./boundary.js";
import { executionTargetSchema } from "./task-packet.js";

export const verificationStatusSchema = z.enum(["passed", "failed", "skipped"]);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

export const executorCompletionStateSchema = z.enum([
  "succeeded",
  "failed",
  "cancelled",
  "needs_review",
]);
export type ExecutorCompletionState = z.infer<
  typeof executorCompletionStateSchema
>;

export const verificationResultSchema = z.object({
  name: z.string().min(1),
  status: verificationStatusSchema,
  details: z.string().optional(),
});
export type VerificationResult = z.infer<typeof verificationResultSchema>;

export const executionArtifactsSchema = z.object({
  patchRef: z.string().optional(),
  verificationResults: z.array(verificationResultSchema).default([]),
  followUps: z.array(z.string()).default([]),
  escalationReason: z.string().optional(),
});
export type ExecutionArtifacts = z.infer<typeof executionArtifactsSchema>;

export const executorResultSchema = z.object({
  packetId: z.string().min(1),
  boundary: z.union([
    boundarySchema.extract(["work"]),
    boundarySchema.extract(["private"]),
  ]),
  executionTarget: executionTargetSchema,
  status: executorCompletionStateSchema,
  summary: z.string().min(1),
  patchRef: z.string().optional(),
  verificationResults: z.array(verificationResultSchema).default([]),
  followUps: z.array(z.string()).default([]),
  approvalRequired: z.boolean().default(false),
  escalationReason: z.string().optional(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime(),
});
export type ExecutorResult = z.infer<typeof executorResultSchema>;
