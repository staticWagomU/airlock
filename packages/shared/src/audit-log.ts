import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const auditActionSchema = z.enum([
  "approve",
  "reject",
  "hold",
  "dispatch",
  "complete",
  "cancel",
  "reassign",
  "escalate",
]);
export type AuditAction = z.infer<typeof auditActionSchema>;

export const auditLogEntrySchema = z.object({
  id: z.string(),
  taskId: z.string(),
  action: auditActionSchema,
  boundary: boundarySchema.optional(),
  packetId: z.string().optional(),
  executionProfileRef: z.string().optional(),
  details: z.record(z.unknown()).optional(),
  timestamp: z.string().datetime(),
});
export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;
