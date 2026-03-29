import { z } from "zod";

export interface WorkflowConfig {
  tracker: {
    kind: string;
    active_states: string[];
    terminal_states: string[];
  };
  polling: {
    interval_ms: number;
  };
  workspace: {
    root: string;
  };
  hooks: {
    after_create?: string;
    before_run?: string;
    after_run?: string;
    before_remove?: string;
    timeout_ms: number;
  };
  agent: {
    max_concurrent_agents: number;
    max_retry_backoff_ms: number;
    max_concurrent_agents_by_state: Record<string, number>;
    max_turns: number;
  };
  codex: {
    command: string;
    approval_policy: string;
    thread_sandbox: string;
    turn_sandbox_policy: string;
    turn_timeout_ms: number;
    read_timeout_ms: number;
    stall_timeout_ms: number;
  };
  memory?: {
    enabled: boolean;
    path: string;
    injectIntoPrompt: boolean;
  };
  subAgents?: {
    enabled: boolean;
    maxConcurrent: number;
    maxIterations: number;
  };
  mcp?: {
    configPath: string;
  };
  context?: {
    compressThreshold: number;
    maxSize: number;
    keepRecentCount: number;
  };
  worker?: {
    heartbeat_interval_ms: number;
    heartbeat_timeout_ms: number;
    lease_ttl_ms: number;
    lease_renewal_margin_ms: number;
  };
}

export const workflowConfigSchema = z.object({
  tracker: z.object({
    kind: z.string().default("inbox"),
    active_states: z
      .array(z.string())
      .default(["unclaimed", "claimed", "running", "review"]),
    terminal_states: z.array(z.string()).default(["done", "cancelled"]),
  }),
  polling: z
    .object({
      interval_ms: z.number().positive().default(5000),
    })
    .default({}),
  workspace: z
    .object({
      root: z.string().default("~/symphony-workspaces/"),
    })
    .default({}),
  hooks: z
    .object({
      after_create: z.string().optional(),
      before_run: z.string().optional(),
      after_run: z.string().optional(),
      before_remove: z.string().optional(),
      timeout_ms: z.number().positive().default(60000),
    })
    .default({}),
  agent: z
    .object({
      max_concurrent_agents: z.number().positive().default(10),
      max_retry_backoff_ms: z.number().positive().default(300000),
      max_concurrent_agents_by_state: z
        .record(z.number().nonnegative())
        .default({}),
      max_turns: z.number().positive().default(20),
    })
    .default({}),
  codex: z
    .object({
      command: z.string().default("codex app-server"),
      approval_policy: z.string().default("never"),
      thread_sandbox: z.string().default("workspace-write"),
      turn_sandbox_policy: z.string().default("workspace-write"),
      turn_timeout_ms: z.number().positive().default(3600000),
      read_timeout_ms: z.number().positive().default(5000),
      stall_timeout_ms: z.number().nonnegative().default(300000),
    })
    .default({}),
  memory: z
    .object({
      enabled: z.boolean().default(false),
      path: z.string().default("~/.symphony/memory.json"),
      injectIntoPrompt: z.boolean().default(true),
    })
    .optional(),
  subAgents: z
    .object({
      enabled: z.boolean().default(false),
      maxConcurrent: z.number().positive().default(3),
      maxIterations: z.number().positive().default(5),
    })
    .optional(),
  mcp: z
    .object({
      configPath: z.string().default("~/.symphony/mcp.json"),
    })
    .optional(),
  context: z
    .object({
      compressThreshold: z.number().positive().default(80000),
      maxSize: z.number().positive().default(100000),
      keepRecentCount: z.number().positive().default(10),
    })
    .optional(),
  worker: z
    .object({
      heartbeat_interval_ms: z.number().int().positive().default(30000),
      heartbeat_timeout_ms: z.number().int().positive().default(90000),
      lease_ttl_ms: z.number().int().positive().default(300000),
      lease_renewal_margin_ms: z.number().int().positive().default(60000),
    })
    .optional(),
});

export interface WorkflowDefinition {
  config: WorkflowConfig;
  promptTemplate: string;
}
