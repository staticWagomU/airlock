import { z } from "zod";

/**
 * Schema for the `data` field of a `response.completed` event.
 */
export const openAICompletedDataSchema = z.object({
  id: z.string(),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    total_tokens: z.number(),
  }),
});

export type OpenAICompletedData = z.infer<typeof openAICompletedDataSchema>;

/**
 * Schema for the `data` field of a `response.output_text.delta` event.
 */
export const openAIDeltaDataSchema = z.object({
  delta: z.string().default(""),
});

export type OpenAIDeltaData = z.infer<typeof openAIDeltaDataSchema>;

/**
 * Schema for the `data` field of a `response.output_text.done` event.
 */
export const openAIDoneDataSchema = z.object({
  text: z.string().default(""),
});

export type OpenAIDoneData = z.infer<typeof openAIDoneDataSchema>;

/**
 * Schema for the `data` field of a `response.failed` event.
 */
export const openAIFailedDataSchema = z.object({
  error: z.string().default("Unknown API error"),
});

export type OpenAIFailedData = z.infer<typeof openAIFailedDataSchema>;
