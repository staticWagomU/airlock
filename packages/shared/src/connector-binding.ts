// ConnectorBinding: separates connector identity/permissions from adapter implementation
// ConnectorConfiguration conflates both; this splits them

import { z } from "zod";
import { boundarySchema } from "./boundary.js";
import { connectorKindSchema, connectorCapabilityModeSchema } from "./connector-capability.js";

export const connectorBindingSchema = z.object({
  bindingId: z.string().min(1),
  connectorKind: connectorKindSchema,
  boundary: boundarySchema,
  // Identity
  accountId: z.string().optional(),
  workspaceId: z.string().optional(),
  label: z.string().optional(),
  // Access control
  allowedProfiles: z.array(z.string()).default([]), // ClawProfile IDs; empty = all
  allowedModes: z.array(connectorCapabilityModeSchema).default(["read"]),
  // Status
  enabled: z.boolean().default(true),
});

export type ConnectorBinding = z.infer<typeof connectorBindingSchema>;
