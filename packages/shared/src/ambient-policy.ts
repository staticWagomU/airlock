import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const actionPolicyLevelSchema = z.enum(["auto", "review", "forbidden"]);
export type ActionPolicyLevel = z.infer<typeof actionPolicyLevelSchema>;

export const taskApprovalStatusSchema = z.enum([
  "auto",
  "needs_review",
  "forbidden",
]);
export type TaskApprovalStatus = z.infer<typeof taskApprovalStatusSchema>;

export const actionPolicyTargetSchema = z.enum([
  "email_read",
  "email_draft",
  "email_send",
  "slack_read",
  "slack_draft",
  "slack_send",
  "calendar_read",
  "calendar_write",
  "line_works_read",
  "line_works_draft",
  "line_works_send",
  "coding",
  "research",
  "summarization",
  "document_drafting",
  "pr_create",
  "merge",
  "deploy",
  "publish",
  "delete",
  "payment",
]);
export type ActionPolicyTarget = z.infer<typeof actionPolicyTargetSchema>;

export const actionPolicyRuleSchema = z.object({
  boundary: boundarySchema,
  target: actionPolicyTargetSchema,
  level: actionPolicyLevelSchema,
  note: z.string().optional(),
});
export type ActionPolicyRule = z.infer<typeof actionPolicyRuleSchema>;

export const ambientApprovalPolicySchema = z.object({
  rules: z.array(actionPolicyRuleSchema).default([]),
});
export type AmbientApprovalPolicy = z.infer<typeof ambientApprovalPolicySchema>;

