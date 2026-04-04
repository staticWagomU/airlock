import { z } from "zod";
import { ambientTaskSchema } from "./ambient-task.js";
import { boundarySchema } from "./boundary.js";
import { clawProfileSchema } from "./claw-profile.js";
import { connectorConfigurationSchema } from "./connector-capability.js";
import { executionProfileSchema } from "./execution-profile.js";
import {
  longTermMemoryEntrySchema,
  shortTermMemoryEntrySchema,
} from "./ambient-memory.js";

export const ambientControlPlaneSnapshotSchema = z.object({
  selectedBoundary: boundarySchema,
  ambientTasks: z.array(ambientTaskSchema),
  connectorConfigurations: z.array(connectorConfigurationSchema),
  shortTermMemoryEntries: z.array(shortTermMemoryEntrySchema),
  longTermMemoryEntries: z.array(longTermMemoryEntrySchema),
  approvalQueue: z.array(ambientTaskSchema),
  ambiguousQueue: z.array(ambientTaskSchema),
  // Profile-aware fields
  selectedProfile: clawProfileSchema.optional(),
  availableProfiles: z.array(clawProfileSchema).optional(),
  executionProfiles: z.array(executionProfileSchema).optional(),
  updatedAt: z.string().datetime(),
});
export type AmbientControlPlaneSnapshot = z.infer<
  typeof ambientControlPlaneSnapshotSchema
>;
