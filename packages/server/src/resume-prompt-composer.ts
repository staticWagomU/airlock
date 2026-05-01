import type { Boundary, TaskPacket } from "@airlock/shared";

export type ResumeAttemptSummary = {
  runId: string;
  state: string;
  reason?: string;
  updatedAt?: string;
};

export type ResumePromptInput = {
  boundary: Boundary;
  taskPacket: TaskPacket;
  latestRunNote?: string;
  gitStatus?: string;
  diffSummary?: string;
  logTail?: string;
  validationResult?: string;
  stoppedReason?: string;
  attemptHistory?: ResumeAttemptSummary[];
};

export function composeResumePrompt(input: ResumePromptInput): string {
  return [
    "# Resume Run",
    "",
    "Continue this task from the current workspace state.",
    "Do not assume access to Work/Private memory or connector credentials beyond the task packet below.",
    "Do not send external communications.",
    "",
    "## Boundary",
    "",
    input.boundary,
    "",
    "## Task Packet",
    "",
    renderTaskPacket(input.taskPacket),
    ...section("Latest Run Note", input.latestRunNote),
    ...section("Git Status", input.gitStatus),
    ...section("Diff Summary", input.diffSummary),
    ...section("Log Tail", input.logTail),
    ...section("Validation Result", input.validationResult),
    ...section("Stopped Reason", input.stoppedReason),
    ...attemptSection(input.attemptHistory ?? []),
  ]
    .join("\n")
    .trim();
}

function renderTaskPacket(packet: TaskPacket): string {
  return [
    `packet_id: ${packet.packetId}`,
    `task_id: ${packet.provenance.taskId}`,
    `repo_path: ${packet.repo.path}`,
    packet.repo.branch ? `repo_branch: ${packet.repo.branch}` : undefined,
    `title: ${packet.objective.title}`,
    "",
    packet.objective.description,
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

function section(title: string, value?: string): string[] {
  if (!value || value.trim().length === 0) return [];
  return ["", `## ${title}`, "", value.trim()];
}

function attemptSection(attempts: ResumeAttemptSummary[]): string[] {
  if (attempts.length === 0) return [];
  return [
    "",
    "## Attempt History",
    "",
    ...attempts.map((attempt) =>
      [
        `- ${attempt.runId}: ${attempt.state}`,
        attempt.reason ? ` (${attempt.reason})` : "",
        attempt.updatedAt ? ` at ${attempt.updatedAt}` : "",
      ].join(""),
    ),
  ];
}
