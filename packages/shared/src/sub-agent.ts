import { z } from "zod";

export const subAgentTaskStatusSchema = z.enum([
  "running",
  "completed",
  "failed",
]);

export type SubAgentTaskStatus = z.infer<typeof subAgentTaskStatusSchema>;

export const subAgentTaskSchema = z.object({
  id: z.string().regex(/^sa-\d+$/, "id must match 'sa-{seq}' format"),
  parentTaskId: z.string().min(1),
  prompt: z.string().min(1),
  status: subAgentTaskStatusSchema,
  result: z.string().optional(),
  error: z.string().optional(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});

export type SubAgentTask = z.infer<typeof subAgentTaskSchema>;
