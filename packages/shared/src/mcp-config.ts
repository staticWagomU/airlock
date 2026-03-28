import { z } from "zod";

export const mcpServerConfigSchema = z.object({
  name: z.string().min(1),
  command: z.string().min(1),
  args: z.array(z.string()),
  env: z.record(z.string()).optional(),
});

export type MCPServerConfig = z.infer<typeof mcpServerConfigSchema>;
