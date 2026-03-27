import { z } from "zod";
import type { AgentSession, TokenUsage } from "./agent-runner.js";
import { agentSessionSchema, tokenUsageSchema } from "./agent-runner.js";
import type { InboxEntry } from "./inbox-entry.js";
import { inboxEntrySchema } from "./inbox-entry.js";
import type { TaskMarkdown } from "./task-markdown.js";
import { taskMarkdownSchema } from "./task-markdown.js";

export interface TriageResult {
  entry: InboxEntry;
  suggestion: "ai" | "human";
  confidence: "high" | "medium" | "low";
  reason: string;
}

export const triageResultSchema = z.object({
  entry: inboxEntrySchema,
  suggestion: z.enum(["ai", "human"]),
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string(),
});

export interface RunningEntry {
  task: TaskMarkdown;
  session: AgentSession;
  startedAt: string;
}

export const runningEntrySchema = z.object({
  task: taskMarkdownSchema,
  session: agentSessionSchema,
  startedAt: z.string().datetime(),
});

export interface RetryEntry {
  taskId: string;
  attempt: number;
  dueAt: string;
  error: string | null;
}

export const retryEntrySchema = z.object({
  taskId: z.string().min(1),
  attempt: z.number().int().positive(),
  dueAt: z.string().datetime(),
  error: z.string().nullable(),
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
});
