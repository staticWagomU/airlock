import { z } from "zod";
import {
  longTermMemoryKindSchema,
  shortTermMemoryKindSchema,
} from "./ambient-memory.js";
import {
  ambientTaskKindSchema,
  ambientTaskSourceKindSchema,
} from "./ambient-task.js";
import type { Boundary } from "./boundary.js";
import { boundarySchema } from "./boundary.js";
import type { TaskMarkdown } from "./task-markdown.js";
import { taskMarkdownSchema } from "./task-markdown.js";
import { executionTargetSchema } from "./task-packet.js";
import type { TaskMode } from "./task-state.js";
import { taskModeSchema } from "./task-state.js";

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

export interface AmbientIngestRequest {
  input: string;
  boundary?: Boundary;
  kind?: z.infer<typeof ambientTaskKindSchema>;
  connector?: z.infer<typeof ambientTaskSourceKindSchema>;
  accountId?: string;
  workspaceId?: string;
}

export const ambientIngestRequestSchema = z.object({
  input: z.string().min(1),
  boundary: boundarySchema.optional(),
  kind: ambientTaskKindSchema.optional(),
  connector: ambientTaskSourceKindSchema.optional(),
  accountId: z.string().min(1).optional(),
  workspaceId: z.string().min(1).optional(),
});

export interface AmbientCreateShortTermMemoryRequest {
  boundary: Boundary;
  kind: z.infer<typeof shortTermMemoryKindSchema>;
  content: string;
  sourceRefs?: string[];
  taskId?: string;
  ttlHours?: number;
}

export const ambientCreateShortTermMemoryRequestSchema = z.object({
  boundary: boundarySchema,
  kind: shortTermMemoryKindSchema,
  content: z.string().min(1),
  sourceRefs: z.array(z.string()).optional(),
  taskId: z.string().min(1).optional(),
  ttlHours: z
    .number()
    .positive()
    .max(24 * 30)
    .optional(),
});

export interface AmbientPromoteMemoryRequest {
  entryIds: string[];
  fact: string;
  kind: z.infer<typeof longTermMemoryKindSchema>;
}

export const ambientPromoteMemoryRequestSchema = z.object({
  entryIds: z.array(z.string().min(1)).min(1),
  fact: z.string().min(1),
  kind: longTermMemoryKindSchema,
});

export interface AmbientTaskReviewRequest {
  boundary?: Boundary;
}

export const ambientTaskReviewRequestSchema = z.object({
  boundary: boundarySchema.optional(),
});

export interface AmbientDispatchRequest {
  repoPath: string;
  branch?: string;
  title?: string;
  description?: string;
  successCriteria?: string[];
  relevantFacts?: string[];
  relatedLinks?: string[];
  executionTarget?: z.infer<typeof executionTargetSchema>;
}

export const ambientDispatchRequestSchema = z.object({
  repoPath: z.string().min(1),
  branch: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  successCriteria: z.array(z.string()).optional(),
  relevantFacts: z.array(z.string()).optional(),
  relatedLinks: z.array(z.string()).optional(),
  executionTarget: executionTargetSchema.optional(),
});

export interface ErrorResponse {
  error: string;
  details?: string;
}

export const errorResponseSchema = z.object({
  error: z.string(),
  details: z.string().optional(),
});
