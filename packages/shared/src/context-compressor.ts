import { z } from "zod";

export const contextCompressorConfigSchema = z.object({
  compressThreshold: z.number().positive().default(80_000),
  maxContextSize: z.number().positive().default(100_000),
  keepRecentCount: z.number().positive().default(10),
});

export type ContextCompressorConfig = z.infer<
  typeof contextCompressorConfigSchema
>;

export const agentMessageRoleSchema = z.enum([
  "system",
  "user",
  "assistant",
  "tool",
]);

export type AgentMessageRole = z.infer<typeof agentMessageRoleSchema>;

export const agentMessageSchema = z.object({
  role: agentMessageRoleSchema,
  content: z.string(),
  timestamp: z.string().datetime().optional(),
});

export type AgentMessage = z.infer<typeof agentMessageSchema>;
