import { exec as execCb } from "node:child_process";
import { mkdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { TaskMarkdown, WorkflowConfig } from "@symphony/shared";

const exec = promisify(execCb);

/**
 * Manages workspace directories for tasks.
 */
export class WorkspaceManager {
  private root: string;
  private hooks?: WorkflowConfig["hooks"];

  constructor(config: { root: string; hooks?: WorkflowConfig["hooks"] }) {
    this.root = resolve(config.root);
    this.hooks = config.hooks;
  }

  /**
   * Update the workspace root and hooks configuration.
   * Called when WORKFLOW.md is reloaded to propagate new settings.
   */
  updateConfig(config: {
    root: string;
    hooks?: WorkflowConfig["hooks"];
  }): void {
    this.root = resolve(config.root);
    this.hooks = config.hooks;
  }

  /**
   * Create a workspace directory for a task.
   * Path: <root>/<repo>/task-<id>
   */
  async createWorkspace(
    task: TaskMarkdown,
  ): Promise<{ path: string; created: boolean }> {
    const repoDir = task.repo || "default";
    const workspacePath = join(this.root, repoDir, `task-${task.id}`);

    this.assertWithinRoot(workspacePath);

    let alreadyExists = false;
    try {
      const s = await stat(workspacePath);
      if (s.isDirectory()) {
        alreadyExists = true;
      }
    } catch {
      // Directory does not exist yet — will be created
    }

    if (alreadyExists) {
      return { path: workspacePath, created: false };
    }

    await mkdir(workspacePath, { recursive: true });

    if (this.hooks?.after_create) {
      await this.runHook(
        this.hooks.after_create,
        workspacePath,
        this.hooks.timeout_ms,
      );
    }

    return { path: workspacePath, created: true };
  }

  /**
   * Remove a workspace directory for a task.
   */
  async removeWorkspace(task: TaskMarkdown): Promise<void> {
    const repoDir = task.repo || "default";
    const workspacePath = join(this.root, repoDir, `task-${task.id}`);

    this.assertWithinRoot(workspacePath);

    if (this.hooks?.before_remove) {
      await this.runHook(
        this.hooks.before_remove,
        workspacePath,
        this.hooks.timeout_ms,
      );
    }

    await rm(workspacePath, { recursive: true, force: true });
  }

  /**
   * Run a hook script in a given working directory with a timeout.
   */
  async runHook(
    hookScript: string,
    cwd: string,
    timeoutMs: number,
  ): Promise<{ stdout: string; stderr: string }> {
    // NOTE: hookScript is user-configured in WORKFLOW.md and intentionally executed as shell commands.
    // If hooks ever accept untrusted input, replace exec() with execFile() to prevent injection.
    const { stdout, stderr } = await exec(hookScript, {
      cwd,
      timeout: timeoutMs,
    });
    return { stdout, stderr };
  }

  /**
   * Assert that a path is within the workspace root to prevent path traversal.
   */
  private assertWithinRoot(targetPath: string): void {
    const resolved = resolve(targetPath);
    if (!resolved.startsWith(this.root)) {
      throw new Error(
        `Path safety violation: ${resolved} is outside workspace root ${this.root}`,
      );
    }
  }
}
