import { z } from "zod";
import { taskMemoryRefsSchema } from "./ambient-memory.js";
import { boundarySchema, boundedCrewSchema } from "./boundary.js";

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
  boundary: z.union([
    boundarySchema.extract(["work"]),
    boundarySchema.extract(["private"]),
  ]),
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
  executionProfileRef: z.string().optional(), // ExecutionProfile.profileId reference
  credentialScopeRef: z.string().optional(), // CredentialScope.scopeId reference
});
export type TaskPacket = z.infer<typeof taskPacketSchema>;

const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_SUMMARY_LENGTH = 500;
const MAX_LIST_ITEMS = 12;
const MAX_LIST_ITEM_LENGTH = 240;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function truncate(value: string, maxLength: number): string {
  return value.length > maxLength
    ? `${value.slice(0, maxLength - 3)}...`
    : value;
}

function sanitizeStringList(values: string[], maxLength: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const normalized = truncate(normalizeWhitespace(value), maxLength);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
    if (result.length >= MAX_LIST_ITEMS) break;
  }

  return result;
}

export function redactTaskPacket(packet: TaskPacket): TaskPacket {
  return {
    ...packet,
    objective: {
      ...packet.objective,
      title: truncate(
        normalizeWhitespace(packet.objective.title),
        MAX_TITLE_LENGTH,
      ),
      description: truncate(
        normalizeWhitespace(packet.objective.description),
        MAX_DESCRIPTION_LENGTH,
      ),
      successCriteria: sanitizeStringList(
        packet.objective.successCriteria,
        MAX_LIST_ITEM_LENGTH,
      ),
    },
    context: {
      ...packet.context,
      summary: truncate(
        normalizeWhitespace(packet.context.summary),
        MAX_SUMMARY_LENGTH,
      ),
      relevantFacts: sanitizeStringList(
        packet.context.relevantFacts,
        MAX_LIST_ITEM_LENGTH,
      ),
      relatedLinks: sanitizeStringList(
        packet.context.relatedLinks,
        MAX_LIST_ITEM_LENGTH,
      ),
    },
  };
}

export interface TaskPacketPolicyIssue {
  field: string;
  message: string;
}

export function validateTaskPacketPolicy(
  packet: TaskPacket,
): TaskPacketPolicyIssue[] {
  const issues: TaskPacketPolicyIssue[] = [];
  const allowedTools = new Set(packet.tools.allow);

  // Profile-based validation is performed by the server once dispatch has
  // resolved executionProfileRef / credentialScopeRef.

  if (
    packet.outputs.requirePatch &&
    packet.permissions.filesystem === "read_only"
  ) {
    issues.push({
      field: "permissions.filesystem",
      message: "requirePatch=true is incompatible with filesystem=read_only",
    });
  }

  if (packet.outputs.requireTestResults && !allowedTools.has("tests")) {
    issues.push({
      field: "tools.allow",
      message: "requireTestResults=true requires tests tool permission",
    });
  }

  if (
    packet.permissions.network === "none" &&
    packet.context.relatedLinks.some((link) => /^https?:\/\//.test(link))
  ) {
    issues.push({
      field: "context.relatedLinks",
      message: "network=none should not include remote http(s) related links",
    });
  }

  if (
    packet.permissions.git === "read_only" &&
    packet.outputs.requirePatch &&
    !allowedTools.has("shell") &&
    !allowedTools.has("codex") &&
    !allowedTools.has("claude_code")
  ) {
    issues.push({
      field: "tools.allow",
      message:
        "requirePatch=true requires an execution tool that can produce patch output",
    });
  }

  return issues;
}
