import { z } from "zod";
import { ambientTaskSchema } from "./ambient-task.js";
import { boundarySchema } from "./boundary.js";
import { connectorConfigurationSchema } from "./connector-capability.js";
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
  updatedAt: z.string().datetime(),
});
export type AmbientControlPlaneSnapshot = z.infer<
  typeof ambientControlPlaneSnapshotSchema
>;
