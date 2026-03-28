import { z } from "zod";

/**
 * Schema for the structured JSON response from the OpenAI triage API call.
 * The model is instructed to return JSON matching this shape.
 */
export const openAITriageResponseSchema = z.object({
  suggestion: z.enum(["ai", "human"]),
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string(),
});

export type OpenAITriageResponse = z.infer<typeof openAITriageResponseSchema>;
