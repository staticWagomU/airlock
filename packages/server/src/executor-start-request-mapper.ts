import type {
  ExecutorLimits,
  ExecutorStartRequest,
  TaskPacket,
  WorkspacePolicy,
} from "@airlock/shared";

export type BuildExecutorStartRequestOptions = {
  runId: string;
  workspacePolicy: WorkspacePolicy;
  limits: ExecutorLimits;
  environment?: Record<string, string>;
};

export function buildExecutorStartRequestFromTaskPacket(
  packet: TaskPacket,
  options: BuildExecutorStartRequestOptions,
): ExecutorStartRequest {
  return {
    boundary: packet.boundary,
    branch: packet.repo.branch,
    environment: options.environment ?? {},
    limits: options.limits,
    prompt: renderExecutorPrompt(packet),
    repo: packet.repo.path,
    runId: options.runId,
    taskId: packet.provenance.taskId,
    workspacePolicy: options.workspacePolicy,
  };
}

function renderExecutorPrompt(packet: TaskPacket): string {
  return [
    `# ${packet.objective.title}`,
    "",
    packet.objective.description,
    "",
    "## Context",
    "",
    packet.context.summary,
    ...renderList("Success Criteria", packet.objective.successCriteria),
    ...renderList("Relevant Facts", packet.context.relevantFacts),
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}

function renderList(title: string, values: string[]): string[] {
  if (values.length === 0) return [];
  return ["", `## ${title}`, "", ...values.map((value) => `- ${value}`)];
}
