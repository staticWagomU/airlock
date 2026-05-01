import { z } from "zod";
import { type Boundary, boundarySchema } from "./boundary.js";
import {
  type ExecutableBoundary,
  executableBoundarySchema,
} from "./executor.js";

export const sshPcExecutorHostConfigSchema = z.object({
  id: z.string().min(1),
  host: z.string().min(1),
  user: z.string().min(1),
  port: z.number().int().min(1).max(65535).default(22),
  identityFile: z.string().min(1).optional(),
  workspaceRoot: z.string().min(1),
  maxConcurrentRuns: z.number().int().positive(),
  allowedBoundaries: z.array(executableBoundarySchema).min(1),
});
export type SshPcExecutorHostConfig = z.infer<
  typeof sshPcExecutorHostConfigSchema
>;

export const sshPcExecutorConfigSchema = z.object({
  hosts: z.array(sshPcExecutorHostConfigSchema).default([]),
});
export type SshPcExecutorConfig = z.infer<typeof sshPcExecutorConfigSchema>;

export type SshPcDispatchPolicyResult =
  | { allowed: true; boundary: ExecutableBoundary }
  | { allowed: false; reason: string };

export function evaluateSshPcDispatchPolicy(
  host: SshPcExecutorHostConfig,
  boundary: Boundary,
): SshPcDispatchPolicyResult {
  const parsedBoundary = boundarySchema.parse(boundary);
  if (parsedBoundary === "ambiguous") {
    return {
      allowed: false,
      reason: "ambiguous boundary cannot be dispatched to ssh-pc",
    };
  }

  if (!host.allowedBoundaries.includes(parsedBoundary)) {
    return {
      allowed: false,
      reason: `ssh-pc host ${host.id} is not allowed for ${parsedBoundary} boundary`,
    };
  }

  return { allowed: true, boundary: parsedBoundary };
}
