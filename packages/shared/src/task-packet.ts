import { z } from "zod";
import { taskMemoryRefsSchema } from "./ambient-memory.js";
import { boundedCrewSchema, boundarySchema } from "./boundary.js";

export const executionTargetSchema = z.enum(["local", "remote"]);
export type ExecutionTarget = z.infer<typeof executionTargetSchema>;

export const filesystemPermissionSchema = z.enum([
  "read_only",
  "workspace_write",
]);
export type FilesystemPermission = z.infer<typeof filesystemPermissionSchema>;

export const networkPermissionSchema = z.enum(["none", "limited", "normal"]);
export type NetworkPermission = z.infer<typeof networkPermissionSchema>;

export const gitPermissionSchema = z.enum(["read_only", "branch_write"]);
export type GitPermission = z.infer<typeof gitPermissionSchema>;

export const externalCommsPermissionSchema = z.enum(["forbidden"]);
export type ExternalCommsPermission = z.infer<
  typeof externalCommsPermissionSchema
>;

export const executorToolSchema = z.enum([
  "claude_code",
  "codex",
  "shell",
  "tests",
]);
export type ExecutorTool = z.infer<typeof executorToolSchema>;

export const taskPacketRepoSchema = z.object({
  path: z.string().min(1),
  branch: z.string().min(1).optional(),
});
export type TaskPacketRepo = z.infer<typeof taskPacketRepoSchema>;

export const taskPacketObjectiveSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  successCriteria: z.array(z.string()).default([]),
});
export type TaskPacketObjective = z.infer<typeof taskPacketObjectiveSchema>;

export const taskPacketContextSchema = z.object({
  summary: z.string().min(1),
  relevantFacts: z.array(z.string()).default([]),
  relatedLinks: z.array(z.string().url()).default([]),
});
export type TaskPacketContext = z.infer<typeof taskPacketContextSchema>;

export const taskPacketPermissionsSchema = z.object({
  filesystem: filesystemPermissionSchema,
  network: networkPermissionSchema,
  git: gitPermissionSchema,
  externalComms: externalCommsPermissionSchema,
});
export type TaskPacketPermissions = z.infer<typeof taskPacketPermissionsSchema>;

export const taskPacketToolsSchema = z.object({
  allow: z.array(executorToolSchema).default([]),
});
export type TaskPacketTools = z.infer<typeof taskPacketToolsSchema>;

export const taskPacketOutputsSchema = z.object({
  requirePatch: z.boolean().default(false),
  requireSummary: z.boolean().default(true),
  requireTestResults: z.boolean().default(false),
});
export type TaskPacketOutputs = z.infer<typeof taskPacketOutputsSchema>;

export const taskPacketProvenanceSchema = z.object({
  taskId: z.string().min(1),
  createdAt: z.string().datetime(),
});
export type TaskPacketProvenance = z.infer<typeof taskPacketProvenanceSchema>;

export const taskPacketSchema = z.object({
  packetId: z.string().min(1),
  boundary: z.union([boundarySchema.extract(["work"]), boundarySchema.extract(["private"])]),
  requester: boundedCrewSchema,
  executionTarget: executionTargetSchema,
  repo: taskPacketRepoSchema,
  objective: taskPacketObjectiveSchema,
  context: taskPacketContextSchema,
  memoryRefs: taskMemoryRefsSchema,
  permissions: taskPacketPermissionsSchema,
  tools: taskPacketToolsSchema,
  outputs: taskPacketOutputsSchema,
  provenance: taskPacketProvenanceSchema,
});
export type TaskPacket = z.infer<typeof taskPacketSchema>;

