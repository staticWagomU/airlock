import type { SshPcExecutorHostConfig } from "@airlock/shared";
import { describe, expect, it } from "vitest";
import type {
  SshCommandRequest,
  SshCommandResult,
} from "../ssh-command-runner.js";
import {
  SshRemoteWorkspaceManager,
  validateBranchName,
  validateRunId,
} from "../ssh-remote-workspace-manager.js";

const host: SshPcExecutorHostConfig = {
  id: "mac-mini",
  host: "mac-mini.local",
  user: "airlock",
  port: 22,
  workspaceRoot: "/Users/airlock/workspaces",
  maxConcurrentRuns: 2,
  allowedBoundaries: ["private"],
};

describe("SshRemoteWorkspaceManager", () => {
  it("derives workspace path only from workspaceRoot and runId", () => {
    const manager = new SshRemoteWorkspaceManager(recordingRunner());

    expect(manager.workspacePathForRun(host, "run_20260501_abc")).toBe(
      "/Users/airlock/workspaces/runs/run_20260501_abc",
    );
  });

  it("rejects unsafe run ids before building a path", () => {
    expect(() => validateRunId("../escape")).toThrow("invalid run id");
    expect(() => validateRunId("run/escape")).toThrow("invalid run id");
  });

  it("rejects unsafe branch names", () => {
    expect(() => validateBranchName("feature/good-1")).not.toThrow();
    expect(() => validateBranchName("../main")).toThrow("invalid branch");
    expect(() => validateBranchName("feature/x;rm")).toThrow("invalid branch");
    expect(() => validateBranchName("bad branch")).toThrow("invalid branch");
    expect(() => validateBranchName("bad@{ref")).toThrow("invalid branch");
  });

  it("prepares a fresh workspace with cleanup, clone, fetch, and checkout", async () => {
    const calls: SshCommandRequest[] = [];
    const manager = new SshRemoteWorkspaceManager(recordingRunner(calls));

    const result = await manager.prepare({
      branch: "agent/issue-123",
      host,
      repo: "git@github.com:staticWagomU/airlock.git",
      runId: "run_123",
      workspacePolicy: "fresh",
    });

    expect(result.workspacePath).toBe("/Users/airlock/workspaces/runs/run_123");
    expect(calls.map((call) => [call.command, call.args])).toEqual([
      ["mkdir", ["-p", "/Users/airlock/workspaces/runs"]],
      ["rm", ["-rf", "/Users/airlock/workspaces/runs/run_123"]],
      [
        "git",
        [
          "clone",
          "git@github.com:staticWagomU/airlock.git",
          "/Users/airlock/workspaces/runs/run_123",
        ],
      ],
      [
        "git",
        [
          "-C",
          "/Users/airlock/workspaces/runs/run_123",
          "fetch",
          "--all",
          "--prune",
        ],
      ],
      [
        "git",
        [
          "-C",
          "/Users/airlock/workspaces/runs/run_123",
          "checkout",
          "agent/issue-123",
        ],
      ],
    ]);
  });

  it("does not cleanup when workspace policy is reuse", async () => {
    const calls: SshCommandRequest[] = [];
    const manager = new SshRemoteWorkspaceManager(recordingRunner(calls));

    await manager.prepare({
      host,
      repo: "git@github.com:staticWagomU/airlock.git",
      runId: "run_123",
      workspacePolicy: "reuse",
    });

    expect(calls.some((call) => call.command === "rm")).toBe(false);
  });
});

function recordingRunner(calls: SshCommandRequest[] = []): {
  run(request: SshCommandRequest): Promise<SshCommandResult>;
} {
  return {
    async run(request) {
      calls.push(request);
      return {
        cancelled: false,
        exitCode: 0,
        signal: null,
        stderr: "",
        stdout: "",
        timedOut: false,
      };
    },
  };
}
