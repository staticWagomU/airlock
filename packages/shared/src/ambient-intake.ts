import { z } from "zod";
import {
  ambientTaskKindSchema,
  ambientTaskSourceKindSchema,
} from "./ambient-task.js";
import { boundarySchema } from "./boundary.js";

export const ambientIntakeEventSchema = z.object({
  rawText: z.string().min(1),
  description: z.string().min(1).optional(),
  sourceKind: ambientTaskSourceKindSchema,
  sourceRef: z.string().min(1).optional(),
  accountId: z.string().min(1).optional(),
  workspaceId: z.string().min(1).optional(),
  boundaryHint: boundarySchema.optional(),
  taskKind: ambientTaskKindSchema.optional(),
  capturedAt: z.string().datetime(),
});
export type AmbientIntakeEvent = z.infer<typeof ambientIntakeEventSchema>;
