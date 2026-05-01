import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnvConnectorCredentialStore } from "../connectors/connector-auth.js";
import {
  GitHubIssueSource,
  mapGitHubIssueLabels,
} from "../connectors/github-issue-source.js";

const mockFetch = vi.fn();

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GitHubIssueSource", () => {
  it("returns ready issues for a repo and filters pull requests", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        issueItem({
          labels: [{ name: "agent:ready" }, { name: "agent:private" }],
        }),
        issueItem({
          id: 2,
          number: 2,
          pull_request: {},
          title: "PR",
        }),
      ]),
    );
    const source = new GitHubIssueSource(githubStore());

    const issues = await source.listReadyIssues({
      owner: "staticWagomU",
      repo: "airlock",
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      body: "Body",
      labels: ["agent:ready", "agent:private"],
      number: 1,
      title: "Issue",
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.github.com/repos/staticWagomU/airlock/issues?labels=agent%3Aready&per_page=20&state=open",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer ghp_test",
        }),
      }),
    );
  });

  it("returns empty array when github credentials are absent", async () => {
    const source = new GitHubIssueSource(new EnvConnectorCredentialStore());

    expect(
      await source.listReadyIssues({ owner: "staticWagomU", repo: "airlock" }),
    ).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("mapGitHubIssueLabels", () => {
  it("maps ready harness private ssh-pc labels", () => {
    expect(
      mapGitHubIssueLabels([
        "agent:ready",
        "agent:harness",
        "agent:private",
        "agent:executor:ssh-pc",
      ]),
    ).toMatchObject({
      approvalStatus: "auto",
      boundary: "private",
      executorKind: "ssh-pc",
      ready: true,
      taskKind: "harness",
    });
  });

  it("blocks high-risk issues for human review", () => {
    expect(
      mapGitHubIssueLabels(["agent:ready", "agent:work", "agent:high-risk"]),
    ).toMatchObject({
      approvalStatus: "needs_review",
      blockedReason: "GitHub issue is labeled agent:high-risk",
      boundary: "work",
      ready: true,
    });
  });

  it("keeps unknown boundary ambiguous and not auto-dispatchable", () => {
    expect(mapGitHubIssueLabels(["agent:ready"])).toMatchObject({
      approvalStatus: "needs_review",
      boundary: "ambiguous",
      blockedReason: "GitHub issue boundary is ambiguous",
    });
  });
});

function githubStore(): EnvConnectorCredentialStore {
  const store = new EnvConnectorCredentialStore();
  store.register("github-primary", {
    kind: "github",
    credentials: { token: "ghp_test" },
  });
  return store;
}

function jsonResponse(body: unknown): Response {
  return {
    headers: new Headers(),
    json: () => Promise.resolve(body),
    ok: true,
    status: 200,
    statusText: "OK",
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response;
}

function issueItem(
  overrides: Partial<{
    id: number;
    number: number;
    title: string;
    body: string | null;
    labels: Array<string | { name?: string | null }>;
    url: string;
    html_url: string;
    updated_at: string;
    pull_request: unknown;
  }> = {},
) {
  return {
    body: "Body",
    html_url: "https://github.com/staticWagomU/airlock/issues/1",
    id: 1,
    labels: [{ name: "agent:ready" }],
    number: 1,
    title: "Issue",
    updated_at: "2026-05-01T12:00:00.000Z",
    url: "https://api.github.com/repos/staticWagomU/airlock/issues/1",
    ...overrides,
  };
}
