import { z } from "zod";
import { boundarySchema } from "./boundary.js";
import { taskModeSchema } from "./task-state.js";

export const classificationConfidenceSchema = z.enum(["high", "medium", "low"]);
export type ClassificationConfidence = z.infer<typeof classificationConfidenceSchema>;

export const taskClassificationSchema = z.object({
  boundary: boundarySchema,
  boundaryConfidence: classificationConfidenceSchema,
  executionMode: taskModeSchema,
  modeConfidence: classificationConfidenceSchema,
  classifiedAt: z.string().datetime(),
});
export type TaskClassification = z.infer<typeof taskClassificationSchema>;
