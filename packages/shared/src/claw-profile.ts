// ClawProfile: a user/agent profile within a boundary
// NOT a new boundary — belongs inside work/private/ambiguous

import { z } from "zod";
import { boundarySchema } from "./boundary.js";

export const clawProfileSchema = z.object({
  profileId: z.string().min(1),
  boundary: boundarySchema,
  displayName: z.string().min(1),
  description: z.string().optional(),
  // References to other abstraction layers (by ID, not inline)
  executionProfileId: z.string().optional(),
  credentialScopeId: z.string().optional(),
  connectorBindingIds: z.array(z.string()).default([]),
  memoryScopeId: z.string().optional(),
  isDefault: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ClawProfile = z.infer<typeof clawProfileSchema>;
