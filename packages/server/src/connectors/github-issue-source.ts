import type { Boundary, ExecutorKind } from "@airlock/shared";
import type { ConnectorCredentialStore } from "./connector-auth.js";
import { fetchWithRetry } from "./connector-retry.js";

const GITHUB_API_BASE = "https://api.github.com";

export type GitHubIssueRef = {
  owner: string;
  repo: string;
};

export type GitHubIssueRecord = {
  id: string;
  number: number;
  title: string;
  body: string;
  labels: string[];
  url: string;
  htmlUrl: string;
  capturedAt: string;
  repo: GitHubIssueRef;
};

export type ListReadyIssuesOptions = {
  accountId?: string;
  limit?: number;
  readyLabel?: string;
};

export class GitHubIssueSource {
  constructor(private readonly credentialStore: ConnectorCredentialStore) {}

  async listReadyIssues(
    repo: GitHubIssueRef,
    options: ListReadyIssuesOptions = {},
  ): Promise<GitHubIssueRecord[]> {
    const accountId = options.accountId ?? "github-primary";
    const cred = this.credentialStore.get(accountId);
    if (!cred || cred.kind !== "github") {
      return [];
    }

    const readyLabel = options.readyLabel ?? "agent:ready";
    const limit = options.limit ?? 20;
    const apiBase = cred.credentials.apiBase ?? GITHUB_API_BASE;
    const params = new URLSearchParams({
      labels: readyLabel,
      per_page: String(Math.min(limit, 100)),
      state: "open",
    });

    const response = await fetchWithRetry(
      `${apiBase}/repos/${repo.owner}/${repo.repo}/issues?${params.toString()}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${cred.credentials.token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      },
    );
    const issues = (await response.json()) as GitHubIssueApiItem[];
    return issues
      .filter((issue) => !("pull_request" in issue))
      .slice(0, limit)
      .map((issue) => toIssueRecord(issue, repo));
  }
}

export type GitHubIssueLabelMapping = {
  ready: boolean;
  taskKind: "coding" | "harness";
  approvalStatus: "auto" | "needs_review" | "forbidden";
  boundary: Boundary;
  executorKind?: ExecutorKind;
  blockedReason?: string;
};

export function mapGitHubIssueLabels(
  labels: string[],
): GitHubIssueLabelMapping {
  const normalized = new Set(labels.map((label) => label.toLowerCase()));
  const highRisk = normalized.has("agent:high-risk");
  const boundary = normalized.has("agent:work")
    ? "work"
    : normalized.has("agent:private")
      ? "private"
      : "ambiguous";

  return {
    approvalStatus: highRisk
      ? "needs_review"
      : boundary === "ambiguous"
        ? "needs_review"
        : "auto",
    blockedReason: highRisk
      ? "GitHub issue is labeled agent:high-risk"
      : boundary === "ambiguous"
        ? "GitHub issue boundary is ambiguous"
        : undefined,
    boundary,
    executorKind: executorKindFromLabels(normalized),
    ready: normalized.has("agent:ready"),
    taskKind: normalized.has("agent:harness") ? "harness" : "coding",
  };
}

type GitHubIssueApiItem = {
  id: number;
  number: number;
  title: string;
  body?: string | null;
  labels: Array<string | { name?: string | null }>;
  url: string;
  html_url: string;
  updated_at?: string;
  pull_request?: unknown;
};

function toIssueRecord(
  issue: GitHubIssueApiItem,
  repo: GitHubIssueRef,
): GitHubIssueRecord {
  return {
    body: issue.body ?? "",
    capturedAt: issue.updated_at ?? new Date().toISOString(),
    htmlUrl: issue.html_url,
    id: String(issue.id),
    labels: issue.labels.flatMap((label) =>
      typeof label === "string" ? [label] : label.name ? [label.name] : [],
    ),
    number: issue.number,
    repo,
    title: issue.title,
    url: issue.url,
  };
}

function executorKindFromLabels(labels: Set<string>): ExecutorKind | undefined {
  if (labels.has("agent:executor:ssh-pc")) return "ssh-pc";
  if (labels.has("agent:executor:exe-dev")) return "exe-dev";
  if (labels.has("agent:executor:sprites")) return "sprites";
  if (labels.has("agent:executor:local-process")) return "local-process";
  if (labels.has("agent:executor:local-tmux")) return "local-tmux";
  return undefined;
}
