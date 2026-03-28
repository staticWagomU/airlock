import { z } from "zod";
import type { TaskMarkdown } from "./task-markdown.js";

export interface AgentSession {
  sessionId: string;
  threadId: string;
  turnId: string;
  workspacePath: string;
  taskId: string;
}

export type AgentEventType = "log" | "status-change" | "token-usage" | "error";

export interface AgentEvent {
  type: AgentEventType;
  timestamp: string;
  payload: Record<string, unknown>;
}

export type AgentStatus = "running" | "completed" | "failed";

export interface TokenUsage {
  input: number;
  output: number;
  total: number;
}

export interface AgentRunner {
  initialize(workspace: string, task: TaskMarkdown): Promise<AgentSession>;
  run(session: AgentSession, prompt: string): AsyncIterableIterator<AgentEvent>;
  cancel(session: AgentSession): Promise<void>;
  getStatus(session: AgentSession): Promise<AgentStatus>;
  getTokenUsage(session: AgentSession): Promise<TokenUsage>;
  cleanup(session: AgentSession): void;
}

export interface BaseSessionState {
  session: AgentSession;
  status: AgentStatus;
  tokenUsage: TokenUsage;
  completedAt?: number;
}

export const agentSessionSchema = z.object({
  sessionId: z.string().min(1),
  threadId: z.string().min(1),
  turnId: z.string().min(1),
  workspacePath: z.string().min(1),
  taskId: z.string().min(1),
});

export const agentEventTypeSchema = z.enum([
  "log",
  "status-change",
  "token-usage",
  "error",
]);

export const agentEventSchema = z.object({
  type: agentEventTypeSchema,
  timestamp: z.string().datetime(),
  payload: z.record(z.unknown()),
});

export const agentStatusSchema = z.enum(["running", "completed", "failed"]);

export const tokenUsageSchema = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  total: z.number().nonnegative(),
});

export const baseSessionStateSchema = z.object({
  session: agentSessionSchema,
  status: agentStatusSchema,
  tokenUsage: tokenUsageSchema,
  completedAt: z.number().optional(),
});

// --- Additional types for ambient agent design ---

export interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  safe: boolean;
}

export const agentToolSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  parameters: z.record(z.unknown()),
  safe: z.boolean(),
});

export const approvalPolicySchema = z.enum([
  "never",
  "on-failure",
  "on-request",
]);

export type ApprovalPolicy = z.infer<typeof approvalPolicySchema>;

export const sandboxModeSchema = z.enum([
  "workspace-write",
  "read-only",
  "full-access",
]);

export type SandboxMode = z.infer<typeof sandboxModeSchema>;

export interface AgentRunnerConfig {
  autonomousMode: boolean;
  maxIterations: number;
  maxTurns: number;
  approvalPolicy: ApprovalPolicy;
  sandboxMode: SandboxMode;
}

export const agentRunnerConfigSchema = z.object({
  autonomousMode: z.boolean().default(false),
  maxIterations: z.number().positive().default(20),
  maxTurns: z.number().positive().default(20),
  approvalPolicy: approvalPolicySchema.default("on-failure"),
  sandboxMode: sandboxModeSchema.default("workspace-write"),
});
