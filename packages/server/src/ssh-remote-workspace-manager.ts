import { posix as path } from "node:path";
import type { SshPcExecutorHostConfig, WorkspacePolicy } from "@airlock/shared";
import type {
  SshCommandResult,
  SshCommandRunner,
} from "./ssh-command-runner.js";

export type RemoteWorkspacePrepareRequest = {
  host: SshPcExecutorHostConfig;
  runId: string;
  repo: string;
  branch?: string;
  workspacePolicy: WorkspacePolicy;
};

export type RemoteWorkspacePrepareResult = {
  workspacePath: string;
};

export type RemoteWorkspaceCommandRunner = Pick<SshCommandRunner, "run">;

export class SshRemoteWorkspaceManager {
  constructor(private readonly runner: RemoteWorkspaceCommandRunner) {}

  workspacePathForRun(host: SshPcExecutorHostConfig, runId: string): string {
    const safeRunId = validateRunId(runId);
    return path.join(host.workspaceRoot, "runs", safeRunId);
  }

  async prepare(
    request: RemoteWorkspacePrepareRequest,
  ): Promise<RemoteWorkspacePrepareResult> {
    const workspacePath = this.workspacePathForRun(request.host, request.runId);
    const parentPath = path.dirname(workspacePath);

    await this.mustRun(request.host, "mkdir", ["-p", parentPath]);
    if (request.workspacePolicy === "fresh") {
      await this.mustRun(request.host, "rm", ["-rf", workspacePath]);
    }

    await this.mustRun(request.host, "git", [
      "clone",
      request.repo,
      workspacePath,
    ]);
    await this.mustRun(request.host, "git", [
      "-C",
      workspacePath,
      "fetch",
      "--all",
      "--prune",
    ]);

    if (request.branch) {
      await this.mustRun(request.host, "git", [
        "-C",
        workspacePath,
        "checkout",
        validateBranchName(request.branch),
      ]);
    }

    return { workspacePath };
  }

  private async mustRun(
    host: SshPcExecutorHostConfig,
    command: string,
    args: string[],
  ): Promise<SshCommandResult> {
    const result = await this.runner.run({ args, command, host });
    if (result.exitCode !== 0) {
      throw new Error(
        `remote command failed: ${command} exit=${result.exitCode ?? "signal"} ${result.stderr}`.trim(),
      );
    }
    return result;
  }
}

export function validateRunId(runId: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(runId)) {
    throw new Error("invalid run id for remote workspace path");
  }
  return runId;
}

export function validateBranchName(branch: string): string {
  if (
    branch.length === 0 ||
    branch.length > 160 ||
    branch.startsWith("/") ||
    branch.endsWith("/") ||
    branch.includes("..") ||
    branch.includes("//") ||
    branch.includes("@{") ||
    /[\s~^:?*[\\\];&|$`()<>!]/.test(branch) ||
    hasControlCharacter(branch)
  ) {
    throw new Error("invalid branch name for remote workspace checkout");
  }
  return branch;
}

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((char) => {
    const code = char.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}
