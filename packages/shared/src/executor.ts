import { z } from "zod";
import { runStateSchema } from "./run-state.js";

// 設計 §6 の Executor 抽象。Airlock control plane と各実行先 (SSH PC,
// exe.dev, Sprites, local-process, local-tmux) との間の正式な契約。
//
// 既存の worker-protocol.ts (WorkerHeartbeat / WorkerTaskComplete 等) は
// orchestrator ↔ worker 間の wire protocol で、Executor 抽象とは
// レイヤーが異なる。executor-result.ts (ExecutorResult / ExecutionArtifacts)
// は task 完了後の成果物表現で、これも別。実装層 (Step 3+) で worker-task-executor
// を Executor interface に適合させる際に三者の関係を整理する。

export const EXECUTOR_KINDS = [
  "local-process",
  "local-tmux",
  "ssh-pc",
  "exe-dev",
  "sprites",
] as const;

export const executorKindSchema = z.enum(EXECUTOR_KINDS);
export type ExecutorKind = z.infer<typeof executorKindSchema>;

export const workspacePolicySchema = z.enum(["reuse", "fresh"]);
export type WorkspacePolicy = z.infer<typeof workspacePolicySchema>;

export const executorLimitsSchema = z.object({
  timeoutMs: z.number().int().nonnegative(),
  stallTimeoutMs: z.number().int().nonnegative(),
  maxTurns: z.number().int().nonnegative(),
});
export type ExecutorLimits = z.infer<typeof executorLimitsSchema>;

export const executorStartRequestSchema = z.object({
  taskId: z.string().min(1),
  runId: z.string().min(1),
  repo: z.string().min(1),
  branch: z.string().min(1).optional(),
  workspacePolicy: workspacePolicySchema,
  prompt: z.string().min(1),
  environment: z.record(z.string(), z.string()),
  limits: executorLimitsSchema,
});
export type ExecutorStartRequest = z.infer<typeof executorStartRequestSchema>;

export const executorRunHandleSchema = z.object({
  runId: z.string().min(1),
  executorRunHandle: z.string().min(1),
});
export type ExecutorRunHandle = z.infer<typeof executorRunHandleSchema>;

export const executorRunStatusSchema = z.object({
  state: runStateSchema,
  lastHeartbeatAt: z.string().datetime().optional(),
  lastFailureReason: z.string().min(1).optional(),
});
export type ExecutorRunStatus = z.infer<typeof executorRunStatusSchema>;

export const executorLogEntrySchema = z.object({
  timestamp: z.string().datetime(),
  level: z.string().min(1).optional(),
  message: z.string(),
});
export type ExecutorLogEntry = z.infer<typeof executorLogEntrySchema>;

export const executorLogChunkSchema = z.object({
  cursor: z.string(),
  entries: z.array(executorLogEntrySchema),
});
export type ExecutorLogChunk = z.infer<typeof executorLogChunkSchema>;

// Executor 契約は型のみ。実装は Step 3 (SshPcExecutor) 以降。
export interface Executor {
  readonly kind: ExecutorKind;
  start(request: ExecutorStartRequest): Promise<ExecutorRunHandle>;
  status(runId: string): Promise<ExecutorRunStatus>;
  logs(runId: string, cursor?: string): Promise<ExecutorLogChunk>;
  resume(runId: string, prompt: string): Promise<void>;
  stop(runId: string, reason: string): Promise<void>;
}
