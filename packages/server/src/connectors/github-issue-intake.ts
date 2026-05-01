import { createHash } from "node:crypto";
import type { AmbientTask, Boundary, ExecutorKind } from "@airlock/shared";
import {
  type GitHubIssueLabelMapping,
  type GitHubIssueRecord,
  mapGitHubIssueLabels,
} from "./github-issue-source.js";

export type GitHubIssueDispatchDefaults = {
  repoPath: string;
  branch: string;
  executorKind?: ExecutorKind;
};

export type GitHubIssueIntakeResult = {
  task: AmbientTask;
  labelMapping: GitHubIssueLabelMapping;
  dispatchDefaults: GitHubIssueDispatchDefaults;
};

export type BuildGitHubIssueIntakeOptions = {
  repoPath: string;
  capturedAt?: string;
};

export function buildGitHubIssueIntake(
  issue: GitHubIssueRecord,
  options: BuildGitHubIssueIntakeOptions,
): GitHubIssueIntakeResult {
  const labelMapping = mapGitHubIssueLabels(issue.labels);
  const capturedAt = options.capturedAt ?? issue.capturedAt;
  const taskId = githubIssueTaskId(issue);
  const sourceRef = githubIssueSourceRef(issue);
  const promptText = issue.body.trim() || issue.title.trim();
  const boundary = labelMapping.boundary;
  const needsReview = labelMapping.approvalStatus !== "auto";

  return {
    dispatchDefaults: {
      branch: githubIssueBranch(issue),
      executorKind: labelMapping.executorKind,
      repoPath: options.repoPath,
    },
    labelMapping,
    task: {
      audit: {
        createdAt: capturedAt,
        updatedAt: capturedAt,
      },
      boundary,
      dispatch: {
        preferredExecution: "none",
      },
      enrichment: {
        confidence: confidenceForBoundary(boundary),
        generatedAt: capturedAt,
        nextActions: [],
        relatedLinks: [issue.htmlUrl],
        summary: issue.title,
      },
      evidence: [
        {
          excerpt: promptText,
          rationale:
            labelMapping.blockedReason ?? "Mapped from GitHub issue labels",
          sourceKind: "github",
          sourceRef,
        },
      ],
      id: taskId,
      kind: labelMapping.taskKind,
      memoryRefs: {
        longTerm: [],
        shortTerm: [],
      },
      original: {
        rawPayloadRef: issue.htmlUrl,
        text: promptText,
        title: issue.title,
      },
      source: {
        capturedAt,
        kind: "github",
        sourceId: sourceRef,
      },
      state: {
        approvalStatus: labelMapping.approvalStatus,
        kind: needsReview ? "awaiting_review" : "new",
      },
    },
  };
}

function confidenceForBoundary(boundary: Boundary): number {
  return boundary === "ambiguous" ? 0.4 : 0.95;
}

function githubIssueTaskId(issue: GitHubIssueRecord): string {
  const digest = createHash("sha256")
    .update(
      `${issue.repo.owner}/${issue.repo.repo}#${issue.number}:${issue.id}`,
    )
    .digest("hex")
    .slice(0, 12);
  return `github-issue-${digest}`;
}

function githubIssueSourceRef(issue: GitHubIssueRecord): string {
  return `github:${issue.repo.owner}/${issue.repo.repo}#${issue.number}`;
}

function githubIssueBranch(issue: GitHubIssueRecord): string {
  return `agent/issue-${issue.number}`;
}
