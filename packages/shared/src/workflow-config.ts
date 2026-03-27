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
    })
    .default({}),
});

export interface WorkflowDefinition {
  config: WorkflowConfig;
  promptTemplate: string;
}
