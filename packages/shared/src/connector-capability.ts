import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const connectorKindSchema = z.enum([
  "email",
  "slack",
  "calendar",
  "line_works",
  "todo_text",
  "manual",
  "system",
]);
export type ConnectorKind = z.infer<typeof connectorKindSchema>;

export const connectorCapabilityModeSchema = z.enum([
  "read",
  "draft",
  "write",
  "send",
]);
export type ConnectorCapabilityMode = z.infer<
  typeof connectorCapabilityModeSchema
>;

export const connectorCapabilitySchema = z.object({
  connector: connectorKindSchema,
  boundary: boundarySchema,
  modes: z.array(connectorCapabilityModeSchema).default([]),
});
export type ConnectorCapability = z.infer<typeof connectorCapabilitySchema>;

export const connectorIdentitySchema = z.object({
  connector: connectorKindSchema,
  accountId: z.string().min(1),
  label: z.string().min(1),
  boundary: boundarySchema,
});
export type ConnectorIdentity = z.infer<typeof connectorIdentitySchema>;

