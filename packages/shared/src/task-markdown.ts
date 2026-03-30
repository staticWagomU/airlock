import { z } from "zod";
import type { TaskMode } from "./task-state.js";
import { taskModeSchema, taskStateSchema } from "./task-state.js";

export interface TaskMarkdown {
  id: string;
  source_line: string;
  state: import("./task-state.js").TaskState;
  mode: TaskMode;
  repo: string;
  host: string;
  agent: string;
  priority: number;
  created_at: string;
  updated_at: string;
  workspace: string;
  branch: string;
  blocked_by: string[];
  retry_count: number;
  lease_token: string | null;
}

export const taskMarkdownSchema = z.object({
  id: z.string().min(1),
  source_line: z.string(),
  state: taskStateSchema,
  mode: taskModeSchema,
  repo: z.string(),
  host: z.string(),
  agent: z.string(),
  priority: z.number().int(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  workspace: z.string(),
  branch: z.string(),
  blocked_by: z.array(z.string()),
  retry_count: z.number().int().nonnegative(),
  lease_token: z.string().nullable(),
});
