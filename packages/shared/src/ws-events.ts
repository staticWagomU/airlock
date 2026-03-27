import { z } from "zod";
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

export interface HeartbeatSummary {
  type: "heartbeat-summary";
  runningCount: number;
  pendingTriageCount: number;
  awaitingDecisionCount: number;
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

const heartbeatSummarySchema = z.object({
  type: z.literal("heartbeat-summary"),
  runningCount: z.number().nonnegative(),
  pendingTriageCount: z.number().nonnegative(),
  awaitingDecisionCount: z.number().nonnegative(),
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
