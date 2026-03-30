import { z } from "zod";
import type { AgentSession, LiveSession, TokenUsage } from "./agent-runner.js";
import {
  agentSessionSchema,
  liveSessionSchema,
  tokenUsageSchema,
} from "./agent-runner.js";
import type { InboxEntry } from "./inbox-entry.js";
import { inboxEntrySchema } from "./inbox-entry.js";
import type { TaskMode } from "./task-state.js";
import { taskModeSchema } from "./task-state.js";
import type {
  AggregateTotals,
  RateLimitSnapshot,
} from "./orchestration-state.js";
import {
  aggregateTotalsSchema,
  rateLimitSnapshotSchema,
} from "./orchestration-state.js";
import type { RunAttempt } from "./run-attempt.js";
import { runAttemptSchema } from "./run-attempt.js";
import type { TaskMarkdown } from "./task-markdown.js";
import { taskMarkdownSchema } from "./task-markdown.js";
import type { LeaseInfo, WorkerInfo } from "./worker.js";
import { leaseInfoSchema, workerInfoSchema } from "./worker.js";

export interface TriageResult {
  entry: InboxEntry;
  suggestion: TaskMode;
  confidence: "high" | "medium" | "low";
  reason: string;
}

export const triageResultSchema = z.object({
  entry: inboxEntrySchema,
  suggestion: taskModeSchema,
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string(),
});

export interface RunningEntry {
  task: TaskMarkdown;
  session: AgentSession;
  liveSession: LiveSession;
  runAttempt: RunAttempt;
  startedAt: string;
}

export const runningEntrySchema = z.object({
  task: taskMarkdownSchema,
  session: agentSessionSchema,
  liveSession: liveSessionSchema,
  runAttempt: runAttemptSchema,
  startedAt: z.string().datetime(),
});

export interface RetryEntry {
  taskId: string;
  identifier: string;
  attempt: number;
  dueAtMs: number;
  timerHandle: unknown;
  error: string | null;
  isContinuation: boolean;
}

export const retryEntrySchema = z.object({
  taskId: z.string().min(1),
  identifier: z.string().min(1),
  attempt: z.number().int().positive(),
  dueAtMs: z.number().nonnegative(),
  timerHandle: z.unknown(),
  error: z.string().nullable(),
  isContinuation: z.boolean(),
});

export interface RuntimeSnapshot {
  pollIntervalMs: number;
  maxConcurrentAgents: number;
  running: Record<string, RunningEntry>;
  claimed: string[];
  retryAttempts: Record<string, RetryEntry>;
  pendingTriage: InboxEntry[];
  awaitingDecision: TriageResult[];
  tokenTotals: TokenUsage;
  timestamp: string;
  completed: string[];
  codexTotals: AggregateTotals;
  codexRateLimits: RateLimitSnapshot | null;
  workers?: WorkerInfo[];
  leases?: LeaseInfo[];
}

export const runtimeSnapshotSchema = z.object({
  pollIntervalMs: z.number().positive(),
  maxConcurrentAgents: z.number().positive(),
  running: z.record(runningEntrySchema),
  claimed: z.array(z.string()),
  retryAttempts: z.record(retryEntrySchema),
  pendingTriage: z.array(inboxEntrySchema),
  awaitingDecision: z.array(triageResultSchema),
  tokenTotals: tokenUsageSchema,
  timestamp: z.string().datetime(),
  completed: z.array(z.string()),
  codexTotals: aggregateTotalsSchema,
  codexRateLimits: rateLimitSnapshotSchema.nullable(),
  workers: z.array(workerInfoSchema).optional(),
  leases: z.array(leaseInfoSchema).optional(),
});
