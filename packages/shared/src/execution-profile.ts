// ExecutionProfile: runtime configuration for task execution
// Determines which runner, model, sandbox policy, tools, and resource limits to use

import { z } from "zod";
import { modelRefSchema } from "./llm-provider.js";

export const sandboxPolicySchema = z.enum(["strict", "standard", "permissive"]);
export type SandboxPolicy = z.infer<typeof sandboxPolicySchema>;

export const executionApprovalPolicySchema = z.enum([
  "always",
  "unsafe_only",
  "never",
]);
export type ExecutionApprovalPolicy = z.infer<
  typeof executionApprovalPolicySchema
>;

export const runnerAdapterSchema = z.enum([
  "mock",
  "claude-code",
  "codex",
  "codex-cli",
]);
export type RunnerAdapter = z.infer<typeof runnerAdapterSchema>;

export const executionProfileSchema = z.object({
  profileId: z.string().min(1),
  displayName: z.string().min(1),
  runnerAdapter: runnerAdapterSchema,
  defaultModelRef: modelRefSchema.optional(),
  sandboxPolicy: sandboxPolicySchema.default("standard"),
  approvalPolicy: executionApprovalPolicySchema.default("unsafe_only"),
  allowedTools: z.array(z.string()).default([]),
  // Resource limits
  maxNetworkPermission: z.enum(["none", "limited", "normal"]).default("normal"),
  maxFilesystemPermission: z
    .enum(["read_only", "workspace_write"])
    .default("workspace_write"),
  maxGitPermission: z
    .enum(["read_only", "branch_write"])
    .default("branch_write"),
  // Execution target preference
  preferredTarget: z.enum(["local", "remote", "auto"]).default("auto"),
});

export type ExecutionProfile = z.infer<typeof executionProfileSchema>;
