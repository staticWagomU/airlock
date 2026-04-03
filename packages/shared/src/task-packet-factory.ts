import {
  deriveAmbientTaskExecutionTarget,
  type AmbientTask,
} from "./ambient-task.js";
import { redactTaskPacket } from "./task-packet.js";
import type {
  ExecutionTarget,
  ExecutorTool,
  FilesystemPermission,
  GitPermission,
  NetworkPermission,
  TaskPacket,
} from "./task-packet.js";

export interface BuildTaskPacketOptions {
  executionTarget?: ExecutionTarget;
  repoPath: string;
  branch?: string;
  title?: string;
  description?: string;
  successCriteria?: string[];
  relevantFacts?: string[];
  relatedLinks?: string[];
  allowedTools?: ExecutorTool[];
  filesystem?: FilesystemPermission;
  network?: NetworkPermission;
  git?: GitPermission;
  requirePatch?: boolean;
  requireSummary?: boolean;
  requireTestResults?: boolean;
  createdAt?: string;
}

function mapBoundaryToRequester(boundary: AmbientTask["boundary"]) {
  return boundary === "private" ? "private_crew" : "work_crew";
}

export function buildTaskPacketFromAmbientTask(
  task: AmbientTask,
  options: BuildTaskPacketOptions,
): TaskPacket {
  if (task.boundary === "ambiguous") {
    throw new Error("Ambiguous tasks cannot be converted into task packets");
  }

  const createdAt = options.createdAt ?? new Date().toISOString();
  const executionTarget =
    options.executionTarget ?? deriveAmbientTaskExecutionTarget(task);

  return redactTaskPacket({
    packetId: `packet-${task.id}-${executionTarget}`,
    boundary: task.boundary,
    requester: mapBoundaryToRequester(task.boundary),
    executionTarget,
    repo: {
      path: options.repoPath,
      branch: options.branch,
    },
    objective: {
      title: options.title ?? task.original.title ?? task.original.text,
      description:
        options.description ??
        task.enrichment.summary ??
        task.original.text,
      successCriteria: options.successCriteria ?? [],
    },
    context: {
      summary: task.enrichment.summary ?? task.original.text,
      relevantFacts: options.relevantFacts ?? [],
      relatedLinks: options.relatedLinks ?? task.enrichment.relatedLinks,
    },
    memoryRefs: task.memoryRefs,
    permissions: {
      filesystem: options.filesystem ?? "workspace_write",
      network: options.network ?? "limited",
      git: options.git ?? "branch_write",
      externalComms: "forbidden",
    },
    tools: {
      allow: options.allowedTools ?? ["codex", "shell", "tests"],
    },
    outputs: {
      requirePatch: options.requirePatch ?? true,
      requireSummary: options.requireSummary ?? true,
      requireTestResults: options.requireTestResults ?? true,
    },
    provenance: {
      taskId: task.id,
      createdAt,
    },
  });
}
