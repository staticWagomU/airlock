import { z } from "zod";
import {
  type TaskMode,
  type TaskState,
  taskModeSchema,
  taskStateSchema,
} from "./task-state.js";

export type TaskMarkdownSourceType = "inbox" | "ambient" | "manual";

export interface TaskMarkdown {
  id: string;
  source_line: string;
  source_repo_path?: string;
  source_ambient_task_id?: string;
  source_type?: TaskMarkdownSourceType;
  required_tools?: string[];
  required_filesystem?: "read_only" | "workspace_write";
  required_network?: "none" | "limited" | "normal";
  required_git?: "read_only" | "branch_write";
  execution_profile_ref?: string;
  credential_scope_ref?: string;
  state: TaskState;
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

export const taskMarkdownSourceTypeSchema = z.enum(["inbox", "ambient", "manual"]);

export const taskMarkdownSchema = z.object({
  id: z.string().min(1),
  source_line: z.string(),
  source_repo_path: z.string().min(1).optional(),
  source_ambient_task_id: z.string().min(1).optional(),
  source_type: taskMarkdownSourceTypeSchema.optional(),
  required_tools: z.array(z.string()).optional(),
  required_filesystem: z.enum(["read_only", "workspace_write"]).optional(),
  required_network: z.enum(["none", "limited", "normal"]).optional(),
  required_git: z.enum(["read_only", "branch_write"]).optional(),
  execution_profile_ref: z.string().min(1).optional(),
  credential_scope_ref: z.string().min(1).optional(),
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
