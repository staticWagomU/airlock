import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  ExecutionArtifacts,
  ExecutorCompletionState,
  TaskStatusUpdate,
} from "@symphony/shared";
import type { ExecutorQueue } from "./executor-queue.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import { splitFrontMatter } from "./workflow-loader.js";

const PACKET_SOURCE_LINE_RE = /^\[packet:([^\]]+)\]/;
const PACKET_REPO_PATH_RE = /^- repo_path:\s*(.+)$/m;
const PACKET_REPO_BRANCH_RE = /^- repo_branch:\s*(.+)$/m;

function mapTaskStateToExecutorStatus(
  state: TaskStatusUpdate["newState"],
): ExecutorCompletionState | null {
  switch (state) {
    case "review":
      return "needs_review";
    case "done":
      return "succeeded";
    case "cancelled":
      return "cancelled";
    default:
      return null;
  }
}

export function extractPacketIdFromSourceLine(
  sourceLine: string,
): string | null {
  const match = sourceLine.match(PACKET_SOURCE_LINE_RE);
  return match?.[1] ?? null;
}

function extractTaskPacketBodyMetadata(body: string): {
  repoPath?: string;
  repoBranch?: string;
} {
  const repoPath = body.match(PACKET_REPO_PATH_RE)?.[1]?.trim();
  const repoBranch = body.match(PACKET_REPO_BRANCH_RE)?.[1]?.trim();
  return {
    repoPath: repoPath && repoPath.length > 0 ? repoPath : undefined,
    repoBranch: repoBranch && repoBranch.length > 0 ? repoBranch : undefined,
  };
}

async function readTaskPacketBodyMetadata(args: {
  tasksDir: string;
  taskId: string;
}): Promise<{ repoPath?: string; repoBranch?: string }> {
  const filePath = join(args.tasksDir, `task-${args.taskId}.md`);
  const content = await readFile(filePath, "utf-8");
  const { body } = splitFrontMatter(content);
  return extractTaskPacketBodyMetadata(body);
}

export async function maybeRecordExecutorResultForTaskEvent(args: {
  event: TaskStatusUpdate;
  executorQueue: ExecutorQueue;
  taskManager: TaskMarkdownManager;
  tasksDir: string;
  artifacts?: ExecutionArtifacts;
}): Promise<void> {
  const status = mapTaskStateToExecutorStatus(args.event.newState);
  if (!status) return;

  const tasks = await args.taskManager.listTasks(args.tasksDir);
  const task = tasks.find((entry) => entry.id === args.event.taskId);
  if (!task) return;

  const packetId = extractPacketIdFromSourceLine(task.source_line);
  if (!packetId) return;

  const packet = args.executorQueue
    .listPackets()
    .find((entry) => entry.packetId === packetId);
  if (!packet) return;

  const emptyTaskPacketBodyMetadata: {
    repoPath?: string;
    repoBranch?: string;
  } = {};
  const taskPacketBody = await readTaskPacketBodyMetadata({
    tasksDir: args.tasksDir,
    taskId: task.id,
  }).catch(() => emptyTaskPacketBodyMetadata);
  const repoPath =
    task.source_repo_path ?? taskPacketBody.repoPath ?? packet.repo.path;
  const repoBranch = taskPacketBody.repoBranch ?? packet.repo.branch;
  const summaryBits = [
    `Task ${task.id} transitioned to ${args.event.newState}`,
    `repo: ${repoPath}`,
  ];
  if (repoBranch) {
    summaryBits.push(`branch: ${repoBranch}`);
  }

  const artifacts = args.artifacts;

  args.executorQueue.saveResult({
    packetId,
    boundary: packet.boundary,
    executionTarget: packet.executionTarget,
    status,
    summary: summaryBits.join(" | "),
    patchRef: artifacts?.patchRef,
    verificationResults: artifacts?.verificationResults ?? [],
    followUps: artifacts?.followUps ?? [],
    approvalRequired: status === "needs_review",
    escalationReason: artifacts?.escalationReason,
    startedAt: task.created_at,
    finishedAt: args.event.timestamp,
  });
}
