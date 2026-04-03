import { z } from "zod";
import type { TokenUsage } from "./agent-runner.js";
import { tokenUsageSchema } from "./agent-runner.js";
import type { ExecutionArtifacts } from "./executor-result.js";
import { executionArtifactsSchema } from "./executor-result.js";
import type { RunAttemptPhase } from "./run-attempt.js";
import { runAttemptPhaseSchema } from "./run-attempt.js";
import type { TaskMarkdown } from "./task-markdown.js";
import { taskMarkdownSchema } from "./task-markdown.js";

// ============================================================
// Worker → Server messages
// ============================================================

export interface WorkerRegister {
  type: "worker-register";
  hostname: string;
  capabilities: string[];
  maxConcurrent: number;
}

export interface WorkerHeartbeat {
  type: "worker-heartbeat";
  workerId: string;
  leaseTokens: string[];
  runningTaskIds: string[];
  tokenUsage?: TokenUsage;
}

export interface WorkerTaskComplete {
  type: "worker-task-complete";
  leaseToken: string;
  taskId: string;
  result: "succeeded" | "failed";
  tokenUsage: TokenUsage;
  message?: string;
  artifacts?: ExecutionArtifacts;
}

export interface WorkerTaskFailed {
  type: "worker-task-failed";
  leaseToken: string;
  taskId: string;
  error: string;
  phase: RunAttemptPhase;
}

export interface WorkerTaskProgress {
  type: "worker-task-progress";
  leaseToken: string;
  taskId: string;
  message: string;
  tokenUsage?: TokenUsage;
}

export type WorkerMessage =
  | WorkerRegister
  | WorkerHeartbeat
  | WorkerTaskComplete
  | WorkerTaskFailed
  | WorkerTaskProgress;

// --- Worker → Server schemas ---

export const workerRegisterSchema = z.object({
  type: z.literal("worker-register"),
  hostname: z.string().min(1),
  capabilities: z.array(z.string()),
  maxConcurrent: z.number().int().positive(),
});

export const workerHeartbeatSchema = z.object({
  type: z.literal("worker-heartbeat"),
  workerId: z.string().min(1),
  leaseTokens: z.array(z.string()),
  runningTaskIds: z.array(z.string()),
  tokenUsage: tokenUsageSchema.optional(),
});

export const workerTaskCompleteSchema = z.object({
  type: z.literal("worker-task-complete"),
  leaseToken: z.string().min(1),
  taskId: z.string().min(1),
  result: z.enum(["succeeded", "failed"]),
  tokenUsage: tokenUsageSchema,
  message: z.string().optional(),
  artifacts: executionArtifactsSchema.optional(),
});

export const workerTaskFailedSchema = z.object({
  type: z.literal("worker-task-failed"),
  leaseToken: z.string().min(1),
  taskId: z.string().min(1),
  error: z.string(),
  phase: runAttemptPhaseSchema,
});

export const workerTaskProgressSchema = z.object({
  type: z.literal("worker-task-progress"),
  leaseToken: z.string().min(1),
  taskId: z.string().min(1),
  message: z.string(),
  tokenUsage: tokenUsageSchema.optional(),
});

export const workerMessageSchema = z.discriminatedUnion("type", [
  workerRegisterSchema,
  workerHeartbeatSchema,
  workerTaskCompleteSchema,
  workerTaskFailedSchema,
  workerTaskProgressSchema,
]);

// ============================================================
// Server → Worker messages
// ============================================================

export interface WorkerConfig {
  heartbeatIntervalMs: number;
  leaseTtlMs: number;
  leaseRenewalMarginMs: number;
}

export interface WorkerRegistered {
  type: "worker-registered";
  workerId: string;
  config: WorkerConfig;
}

export interface TaskAssign {
  type: "task-assign";
  task: TaskMarkdown;
  leaseToken: string;
  leaseTtlMs: number;
  prompt: string;
  agentRunner: string;
}

export interface TaskCancel {
  type: "task-cancel";
  taskId: string;
  leaseToken: string;
  reason: string;
}

export interface LeaseRevoked {
  type: "lease-revoked";
  leaseToken: string;
  taskId: string;
  reason: string;
}

export type OrchestratorMessage =
  | WorkerRegistered
  | TaskAssign
  | TaskCancel
  | LeaseRevoked;

// --- Server → Worker schemas ---

export const workerConfigSchema = z.object({
  heartbeatIntervalMs: z.number().int().positive(),
  leaseTtlMs: z.number().int().positive(),
  leaseRenewalMarginMs: z.number().int().nonnegative(),
});

export const workerRegisteredSchema = z.object({
  type: z.literal("worker-registered"),
  workerId: z.string().min(1),
  config: workerConfigSchema,
});

export const taskAssignSchema = z.object({
  type: z.literal("task-assign"),
  task: taskMarkdownSchema,
  leaseToken: z.string().min(1),
  leaseTtlMs: z.number().int().positive(),
  prompt: z.string().min(1),
  agentRunner: z.string().min(1),
});

export const taskCancelSchema = z.object({
  type: z.literal("task-cancel"),
  taskId: z.string().min(1),
  leaseToken: z.string().min(1),
  reason: z.string(),
});

export const leaseRevokedSchema = z.object({
  type: z.literal("lease-revoked"),
  leaseToken: z.string().min(1),
  taskId: z.string().min(1),
  reason: z.string(),
});

export const orchestratorMessageSchema = z.discriminatedUnion("type", [
  workerRegisteredSchema,
  taskAssignSchema,
  taskCancelSchema,
  leaseRevokedSchema,
]);
