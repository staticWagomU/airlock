import { z } from "zod";
import type { AgentStatus, TokenUsage } from "./agent-runner.js";
import { agentStatusSchema, tokenUsageSchema } from "./agent-runner.js";
import type { InboxEntry } from "./inbox-entry.js";
import { inboxEntrySchema } from "./inbox-entry.js";
import type { UsageSummary } from "./llm-usage.js";
import { usageSummarySchema } from "./llm-usage.js";
import type { TaskMode, TaskState } from "./task-state.js";
import { taskModeSchema, taskStateSchema } from "./task-state.js";
import type { WorkerStatus } from "./worker.js";
import { workerStatusSchema } from "./worker.js";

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
  suggestion: TaskMode;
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

export interface WorkerSummary {
  workerId: string;
  hostname: string;
  status: WorkerStatus;
  runningCount: number;
  lastHeartbeatAt: string;
}

export interface HeartbeatSummary {
  type: "heartbeat-summary";
  runningCount: number;
  pendingTriageCount: number;
  awaitingDecisionCount: number;
  retryQueueCount: number;
  tokenTotals: TokenUsage;
  runningSessions: RunningSessionSummary[];
  workerCount?: number;
  workers?: WorkerSummary[];
  timestamp: string;
}

export interface Escalation {
  type: "escalation";
  taskId: string;
  reason: string;
  severity: "info" | "warning" | "critical";
  timestamp: string;
}

export interface UsageSummaryEvent {
  type: "usage-summary";
  payload: UsageSummary;
}

export type ServerEvent =
  | TaskStatusUpdate
  | AgentLogStream
  | NeedsDecision
  | HeartbeatSummary
  | Escalation
  | UsageSummaryEvent;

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
  suggestion: taskModeSchema,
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

export const workerSummarySchema = z.object({
  workerId: z.string(),
  hostname: z.string(),
  status: workerStatusSchema,
  runningCount: z.number(),
  lastHeartbeatAt: z.string().datetime(),
});

const heartbeatSummarySchema = z.object({
  type: z.literal("heartbeat-summary"),
  runningCount: z.number().nonnegative(),
  pendingTriageCount: z.number().nonnegative(),
  awaitingDecisionCount: z.number().nonnegative(),
  retryQueueCount: z.number().nonnegative().default(0),
  tokenTotals: tokenUsageSchema.default({ input: 0, output: 0, total: 0 }),
  runningSessions: z.array(runningSessionSummarySchema).default([]),
  workerCount: z.number().default(0),
  workers: z.array(workerSummarySchema).default([]),
  timestamp: z.string().datetime(),
});

const escalationSchema = z.object({
  type: z.literal("escalation"),
  taskId: z.string().min(1),
  reason: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
  timestamp: z.string().datetime(),
});

const usageSummaryEventSchema = z.object({
  type: z.literal("usage-summary"),
  payload: usageSummarySchema,
});

export const serverEventSchema = z.discriminatedUnion("type", [
  taskStatusUpdateSchema,
  agentLogStreamSchema,
  needsDecisionSchema,
  heartbeatSummarySchema,
  escalationSchema,
  usageSummaryEventSchema,
]);

export {
  agentLogStreamSchema,
  escalationSchema,
  heartbeatSummarySchema,
  needsDecisionSchema,
  taskStatusUpdateSchema,
  usageSummaryEventSchema,
};
