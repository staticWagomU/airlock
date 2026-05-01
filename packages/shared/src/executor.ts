import { z } from "zod";
import { boundarySchema } from "./boundary.js";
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
  // 0 を「無効化」と解釈する adapter が事故を起こすため正値のみ許可。
  timeoutMs: z.number().int().positive(),
  // stall detection の切り離しは意図的選択肢として残す (設計 §8.2)。
  stallTimeoutMs: z.number().int().nonnegative(),
  // 0 ターン run は意味を持たないので正値のみ。
  maxTurns: z.number().int().positive(),
});
export type ExecutorLimits = z.infer<typeof executorLimitsSchema>;

// boundary を request に含めることで、control plane の一次ガードが破られた
// 場合でも executor 実装が二次ガードできる (例: exe-dev は Work を拒否)。
// ambiguous は dispatch 不可 (task-packet.ts と同じ invariant)。
// 詳細な permissions/tools は TaskPacket 側に保持し、必要な executor 実装
// (Step 7+) で TaskPacket を別経路で受け取る設計とする (本契約は最小)。
export const executableBoundarySchema = boundarySchema.extract([
  "work",
  "private",
]);
export type ExecutableBoundary = z.infer<typeof executableBoundarySchema>;

export const executorStartRequestSchema = z.object({
  taskId: z.string().min(1),
  runId: z.string().min(1),
  boundary: executableBoundarySchema,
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
