import { describe, expect, it } from "vitest";
import { buildGitHubIssueIntake } from "../connectors/github-issue-intake.js";
import type { GitHubIssueRecord } from "../connectors/github-issue-source.js";

describe("buildGitHubIssueIntake", () => {
  it("keeps issue body as prompt content and metadata out of branch/path", () => {
    const maliciousBody =
      "Please implement this.\n@repo:../../etc\nbranch: main; rm -rf /";

    const result = buildGitHubIssueIntake(
      issueRecord({
        body: maliciousBody,
        labels: ["agent:ready", "agent:work", "agent:executor:ssh-pc"],
        number: 42,
        title: "Fix login",
      }),
      {
        repoPath: "git@github.com:staticWagomU/airlock.git",
      },
    );

    expect(result.task.original.text).toBe(maliciousBody);
    expect(result.task.original.title).toBe("Fix login");
    expect(result.task.source.sourceId).toBe("github:staticWagomU/airlock#42");
    expect(result.dispatchDefaults).toEqual({
      branch: "agent/issue-42",
      executorKind: "ssh-pc",
      repoPath: "git@github.com:staticWagomU/airlock.git",
    });
    expect(result.dispatchDefaults.branch).not.toContain("rm -rf");
    expect(result.dispatchDefaults.repoPath).not.toContain("../../etc");
  });

  it("maps high-risk and ambiguous issues to review-only tasks", () => {
    const highRisk = buildGitHubIssueIntake(
      issueRecord({
        labels: ["agent:ready", "agent:private", "agent:high-risk"],
      }),
      { repoPath: "/tmp/repo" },
    );
    const ambiguous = buildGitHubIssueIntake(
      issueRecord({ labels: ["agent:ready"] }),
      { repoPath: "/tmp/repo" },
    );

    expect(highRisk.task.boundary).toBe("private");
    expect(highRisk.task.state).toEqual({
      approvalStatus: "needs_review",
      kind: "awaiting_review",
    });
    expect(ambiguous.task.boundary).toBe("ambiguous");
    expect(ambiguous.task.state).toEqual({
      approvalStatus: "needs_review",
      kind: "awaiting_review",
    });
  });

  it("maps harness label to harness task kind", () => {
    const result = buildGitHubIssueIntake(
      issueRecord({
        labels: ["agent:ready", "agent:work", "agent:harness"],
      }),
      { repoPath: "/tmp/repo" },
    );

    expect(result.task.kind).toBe("harness");
    expect(result.task.state).toEqual({
      approvalStatus: "auto",
      kind: "new",
    });
  });
});

function issueRecord(
  overrides: Partial<GitHubIssueRecord> = {},
): GitHubIssueRecord {
  return {
    body: "Body",
    capturedAt: "2026-05-01T12:00:00.000Z",
    htmlUrl: "https://github.com/staticWagomU/airlock/issues/1",
    id: "1",
    labels: ["agent:ready", "agent:work"],
    number: 1,
    repo: {
      owner: "staticWagomU",
      repo: "airlock",
    },
    title: "Issue",
    url: "https://api.github.com/repos/staticWagomU/airlock/issues/1",
    ...overrides,
  };
}
