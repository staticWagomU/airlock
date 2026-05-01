import {
  type AmbientDispatchRequest,
  type AmbientTask,
  buildTaskPacketFromAmbientTask,
  type TaskPacket,
} from "@airlock/shared";
import type { AmbientCrewRegistry } from "./ambient-crew.js";
import type { AmbientStore } from "./ambient-store.js";
import type { ExecutorQueue } from "./executor-queue.js";
import {
  applyHarnessDispatchPolicy,
  evaluateHarnessPolicy,
} from "./harness-policy.js";
import type { Orchestrator } from "./orchestrator.js";
import type { TaskMarkdownManager } from "./task-markdown-manager.js";
import {
  type RuntimeAgentRunner,
  validateTaskPacketAgainstRuntime,
} from "./task-packet-runtime-policy.js";

export interface AmbientDispatchResult {
  ambientTask: AmbientTask;
  packet: TaskPacket;
  taskId: string;
}

export async function dispatchAmbientTask(args: {
  store: AmbientStore;
  executorQueue: ExecutorQueue;
  taskManager: TaskMarkdownManager;
  orchestrator: Orchestrator;
  tasksDir: string;
  taskId: string;
  request: AmbientDispatchRequest;
  crews?: AmbientCrewRegistry;
  agentRunnerType?: RuntimeAgentRunner;
}): Promise<AmbientDispatchResult | null> {
  const ambientTask = args.store.getTask(args.taskId);
  if (!ambientTask) return null;

  if (ambientTask.boundary === "ambiguous") {
    throw new Error("Ambiguous ambient tasks must be approved before dispatch");
  }

  const crew = args.crews?.forBoundary(ambientTask.boundary);
  const canDispatch = crew
    ? crew.canDispatch(ambientTask)
    : ambientTask.state.approvalStatus === "auto" &&
      ambientTask.state.kind !== "awaiting_review" &&
      ambientTask.state.kind !== "cancelled" &&
      ambientTask.state.kind !== "completed";

  if (!canDispatch) {
    throw new Error("Ambient task is not ready for dispatch");
  }

  const packet = buildTaskPacketFromAmbientTask(ambientTask, {
    executionTarget: args.request.executionTarget,
    repoPath: args.request.repoPath,
    branch: args.request.branch,
    title: args.request.title,
    description: args.request.description,
    successCriteria: args.request.successCriteria,
    relevantFacts: args.request.relevantFacts,
    relatedLinks: args.request.relatedLinks,
  });
  const runtimeIssues = validateTaskPacketAgainstRuntime({
    packet,
    agentRunnerType: args.agentRunnerType,
  });
  if (runtimeIssues.length > 0) {
    throw new Error(runtimeIssues.join("; "));
  }
  const harnessPolicy = evaluateHarnessPolicy(ambientTask);

  args.executorQueue.enqueue(packet);
  const createdTask = await args.taskManager.createTaskFromTaskPacket(
    packet,
    args.tasksDir,
  );

  const updatedAmbientTask: AmbientTask = applyHarnessDispatchPolicy({
    ...ambientTask,
    state: {
      kind: "dispatched",
      approvalStatus: "auto",
    },
    dispatch: {
      preferredExecution: packet.executionTarget,
      localJobId:
        packet.executionTarget === "local" ? createdTask.id : undefined,
      remoteJobId:
        packet.executionTarget === "remote" ? createdTask.id : undefined,
    },
    audit: {
      ...ambientTask.audit,
      updatedAt: new Date().toISOString(),
    },
  });
  args.store.saveTask(updatedAmbientTask);
  if (harnessPolicy.applies) {
    args.orchestrator.recordAudit({
      action: "dispatch",
      boundary: updatedAmbientTask.boundary,
      details: {
        applyRuntimeChangesAfterRestart:
          harnessPolicy.applyRuntimeChangesAfterRestart,
        autoMergeAllowed: harnessPolicy.autoMergeAllowed,
        harness: true,
        reasons: harnessPolicy.reasons,
        requiresAdditionalConfirmation:
          harnessPolicy.requiresAdditionalConfirmation,
        reviewerRequirement: "needs_review_before_terminal",
      },
      packetId: packet.packetId,
      taskId: updatedAmbientTask.id,
    });
  }
  await args.orchestrator.refresh();

  return {
    ambientTask: updatedAmbientTask,
    packet,
    taskId: createdTask.id,
  };
}
