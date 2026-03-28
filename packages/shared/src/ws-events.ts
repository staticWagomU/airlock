import { z } from "zod";
import type { AgentStatus, TokenUsage } from "./agent-runner.js";
import { agentStatusSchema, tokenUsageSchema } from "./agent-runner.js";
import type { InboxEntry } from "./inbox-entry.js";
import { inboxEntrySchema } from "./inbox-entry.js";
import type { TaskState } from "./task-state.js";
import { taskStateSchema } from "./task-state.js";

export interface TaskStatusUpdate {
  type: "task-status-update";
  taskId: string;
  oldState: TaskState;
  newState: TaskState;
  timestamp: string;
}

export interface AgentLogStream {
  type: "agent-log-stream";
  taskId: string;
  sessionId: string;
  message: string;
  timestamp: string;
}

export interface NeedsDecision {
  type: "needs-decision";
  taskId: string;
  entry: InboxEntry;
  suggestion: "ai" | "human";
  confidence: "high" | "medium" | "low";
  reason: string;
  timestamp: string;
}

export interface RunningSessionSummary {
  taskId: string;
  sessionId: string;
  status: AgentStatus;
  elapsedMs: number;
}

export interface HeartbeatSummary {
  type: "heartbeat-summary";
  runningCount: number;
  pendingTriageCount: number;
  awaitingDecisionCount: number;
  retryQueueCount: number;
  tokenTotals: TokenUsage;
  runningSessions: RunningSessionSummary[];
  timestamp: string;
}

export interface Escalation {
  type: "escalation";
  taskId: string;
  reason: string;
  severity: "info" | "warning" | "critical";
  timestamp: string;
}

export type ServerEvent =
  | TaskStatusUpdate
  | AgentLogStream
  | NeedsDecision
  | HeartbeatSummary
  | Escalation;

const taskStatusUpdateSchema = z.object({
  type: z.literal("task-status-update"),
  taskId: z.string().min(1),
  oldState: taskStateSchema,
  newState: taskStateSchema,
  timestamp: z.string().datetime(),
});

const agentLogStreamSchema = z.object({
  type: z.literal("agent-log-stream"),
  taskId: z.string().min(1),
  sessionId: z.string().min(1),
  message: z.string(),
  timestamp: z.string().datetime(),
});

const needsDecisionSchema = z.object({
  type: z.literal("needs-decision"),
  taskId: z.string().min(1),
  entry: inboxEntrySchema,
  suggestion: z.enum(["ai", "human"]),
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string(),
  timestamp: z.string().datetime(),
});

const runningSessionSummarySchema = z.object({
  taskId: z.string().min(1),
  sessionId: z.string().min(1),
  status: agentStatusSchema,
  elapsedMs: z.number().nonnegative(),
});

const heartbeatSummarySchema = z.object({
  type: z.literal("heartbeat-summary"),
  runningCount: z.number().nonnegative(),
  pendingTriageCount: z.number().nonnegative(),
  awaitingDecisionCount: z.number().nonnegative(),
  retryQueueCount: z.number().nonnegative().default(0),
  tokenTotals: tokenUsageSchema.default({ input: 0, output: 0, total: 0 }),
  runningSessions: z.array(runningSessionSummarySchema).default([]),
  timestamp: z.string().datetime(),
});

const escalationSchema = z.object({
  type: z.literal("escalation"),
  taskId: z.string().min(1),
  reason: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
  timestamp: z.string().datetime(),
});

export const serverEventSchema = z.discriminatedUnion("type", [
  taskStatusUpdateSchema,
  agentLogStreamSchema,
  needsDecisionSchema,
  heartbeatSummarySchema,
  escalationSchema,
]);

export {
  agentLogStreamSchema,
  escalationSchema,
  heartbeatSummarySchema,
  needsDecisionSchema,
  taskStatusUpdateSchema,
};
