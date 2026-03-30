import { z } from "zod";
import type { TaskMode } from "./task-state.js";
import { taskModeSchema } from "./task-state.js";
import type { TaskMarkdown } from "./task-markdown.js";
import { taskMarkdownSchema } from "./task-markdown.js";

export interface TaskListResponse {
  tasks: TaskMarkdown[];
}

export const taskListResponseSchema = z.object({
  tasks: z.array(taskMarkdownSchema),
});

export interface TaskDetailResponse {
  task: TaskMarkdown;
}

export const taskDetailResponseSchema = z.object({
  task: taskMarkdownSchema,
});

export interface ApproveRequest {
  mode?: "ai";
}

export const approveRequestSchema = z.object({
  mode: z.literal("ai").optional(),
});

export interface RejectRequest {
  mode?: "human";
}

export const rejectRequestSchema = z.object({
  mode: z.literal("human").optional(),
});

export interface CancelRequest {
  reason?: string;
}

export const cancelRequestSchema = z.object({
  reason: z.string().optional(),
});

export interface ReassignRequest {
  mode: TaskMode;
}

export const reassignRequestSchema = z.object({
  mode: taskModeSchema,
});

export interface RetryRequest {
  force?: boolean;
}

export const retryRequestSchema = z.object({
  force: z.boolean().optional(),
});

export interface ErrorResponse {
  error: string;
  details?: string;
}

export const errorResponseSchema = z.object({
  error: z.string(),
  details: z.string().optional(),
});
