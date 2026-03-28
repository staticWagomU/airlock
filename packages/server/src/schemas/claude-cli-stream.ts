import { z } from "zod";

/**
 * Schema for a single JSON line from `claude --output-format stream-json`.
 *
 * The CLI emits various JSON objects per line. We extract the fields we care
 * about (content, result, usage) and passthrough the rest.
 */
export const claudeStreamEventSchema = z
  .object({
    content: z.string().optional(),
    result: z.string().optional(),
    usage: z
      .object({
        input_tokens: z.number(),
        output_tokens: z.number(),
      })
      .optional(),
  })
  .passthrough();

export type ClaudeStreamEvent = z.infer<typeof claudeStreamEventSchema>;
