import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  type InboxEntry,
  isValidTransition,
  type TaskMarkdown,
  type TaskMode,
  type TaskPacket,
  type TaskState,
  taskMarkdownSchema,
} from "@symphony/shared";
import * as yaml from "js-yaml";
import { selectTaskAgentFromPacket } from "./task-packet-runtime-policy.js";
import { splitFrontMatter } from "./workflow-loader.js";

/**
 * Manages task markdown files with YAML frontmatter.
 */
export class TaskMarkdownManager {
  private sanitizeRepoDir(repoPath: string): string {
    const trimmed = repoPath.trim();
    if (!trimmed) return "default";

    const candidate = basename(trimmed.replace(/[\\/]+$/, ""));
    const sanitized = candidate.replace(/[^A-Za-z0-9._-]+/g, "-");
    return sanitized.length > 0 ? sanitized : "default";
  }

  private buildTaskPacketBody(packet: TaskPacket): string {
    const lines: string[] = [
      "## Task Packet",
      "",
      `- packet_id: ${packet.packetId}`,
      `- boundary: ${packet.boundary}`,
      `- execution_target: ${packet.executionTarget}`,
      `- repo_path: ${packet.repo.path}`,
    ];

    if (packet.repo.branch) {
      lines.push(`- repo_branch: ${packet.repo.branch}`);
    }

    lines.push("", "## Objective", "", packet.objective.description, "");

    if (packet.objective.successCriteria.length > 0) {
      lines.push("## Success Criteria", "");
      for (const criterion of packet.objective.successCriteria) {
        lines.push(`- ${criterion}`);
      }
      lines.push("");
    }

    lines.push("## Context Summary", "", packet.context.summary, "");

    if (packet.context.relevantFacts.length > 0) {
      lines.push("## Relevant Facts", "");
      for (const fact of packet.context.relevantFacts) {
        lines.push(`- ${fact}`);
      }
      lines.push("");
    }

    if (packet.context.relatedLinks.length > 0) {
      lines.push("## Related Links", "");
      for (const link of packet.context.relatedLinks) {
        lines.push(`- ${link}`);
      }
      lines.push("");
    }

    lines.push("## Memory Refs", "");
    lines.push(`- short_term: ${packet.memoryRefs.shortTerm.join(", ")}`);
    lines.push(`- long_term: ${packet.memoryRefs.longTerm.join(", ")}`);
    lines.push("");

    lines.push("## Permissions", "");
    lines.push(`- filesystem: ${packet.permissions.filesystem}`);
    lines.push(`- network: ${packet.permissions.network}`);
    lines.push(`- git: ${packet.permissions.git}`);
    lines.push(`- external_comms: ${packet.permissions.externalComms}`);
    lines.push("");

    lines.push("## Allowed Tools", "");
    for (const tool of packet.tools.allow) {
      lines.push(`- ${tool}`);
    }
    lines.push("");

    lines.push("## Required Outputs", "");
    lines.push(`- require_patch: ${packet.outputs.requirePatch}`);
    lines.push(`- require_summary: ${packet.outputs.requireSummary}`);
    lines.push(`- require_test_results: ${packet.outputs.requireTestResults}`);
    lines.push("");

    return lines.join("\n").trimEnd();
  }

  /**
   * Read a task markdown file and parse its frontmatter.
   */
  async readTask(filePath: string): Promise<TaskMarkdown> {
    const content = await readFile(filePath, "utf-8");
    const { frontMatter } = splitFrontMatter(content);
    if (frontMatter === null) {
      throw new Error("Invalid frontmatter format: missing --- delimiters");
    }
    const data = yaml.load(frontMatter) as Record<string, unknown>;
    return taskMarkdownSchema.parse(data);
  }

  /**
   * Write a task markdown file with YAML frontmatter and optional body.
   */
  async writeTask(
    filePath: string,
    task: TaskMarkdown,
    body?: string,
  ): Promise<void> {
    const frontMatter = yaml.dump(task, {
      lineWidth: -1,
      noRefs: true,
      sortKeys: true,
    });
    const parts = ["---", frontMatter.trimEnd(), "---"];
    if (body !== undefined) {
      parts.push("", body);
    }
    await writeFile(filePath, `${parts.join("\n")}\n`, "utf-8");
  }

  /**
   * Update the state and updated_at fields of a task file.
   */
  async updateTaskState(filePath: string, newState: TaskState): Promise<void> {
    const task = await this.readTask(filePath);

    if (!isValidTransition(task.state, newState)) {
      throw new Error(
        `Invalid state transition: "${task.state}" -> "${newState}"`,
      );
    }

    task.state = newState;
    task.updated_at = new Date().toISOString();

    const content = await readFile(filePath, "utf-8");
    const { body } = splitFrontMatter(content);
    await this.writeTask(filePath, task, body || undefined);
  }

  /**
   * Reassign a task: change its mode and reset state to pending_triage.
   * Only allowed from "unclaimed" state.
   */
  async reassignTask(filePath: string, newMode: TaskMode): Promise<void> {
    const task = await this.readTask(filePath);

    if (!isValidTransition(task.state, "pending_triage")) {
      throw new Error(
        `Cannot reassign task in state "${task.state}": only "unclaimed" tasks can be reassigned`,
      );
    }

    task.state = "pending_triage";
    task.mode = newMode;
    task.updated_at = new Date().toISOString();

    const content = await readFile(filePath, "utf-8");
    const { body } = splitFrontMatter(content);
    await this.writeTask(filePath, task, body || undefined);
  }

  /**
   * List all task markdown files in a directory.
   */
  async listTasks(dir: string): Promise<TaskMarkdown[]> {
    const files = await readdir(dir);
    const mdFiles = files.filter((f) => f.endsWith(".md"));
    const tasks: TaskMarkdown[] = [];

    for (const file of mdFiles) {
      try {
        const task = await this.readTask(join(dir, file));
        tasks.push(task);
      } catch {
        // Skip files that can't be parsed as valid task markdown
      }
    }

    return tasks;
  }

  /**
   * Create a new task markdown file from an InboxEntry.
   */
  async createTaskFromInboxEntry(
    entry: InboxEntry,
    tasksDir: string,
  ): Promise<TaskMarkdown> {
    const id = crypto.randomUUID().slice(0, 8);
    const now = new Date().toISOString();

    const task: TaskMarkdown = {
      id,
      source_line: entry.raw,
      source_type: "inbox",
      state: "pending_triage",
      mode: entry.mode ?? "human",
      repo: entry.repo ?? "",
      required_tools: undefined,
      required_filesystem: undefined,
      required_network: undefined,
      required_git: undefined,
      host: entry.host ?? "",
      agent: "",
      priority: 0,
      created_at: now,
      updated_at: now,
      workspace: "",
      branch: "",
      blocked_by: [],
      retry_count: 0,
      lease_token: null,
    };

    const filePath = join(tasksDir, `task-${id}.md`);
    await this.writeTask(filePath, task, entry.description);
    return task;
  }

  /**
   * Create a new executable task markdown file from a task packet.
   * Packet-backed tasks bypass triage and start as "unclaimed".
   */
  async createTaskFromTaskPacket(
    packet: TaskPacket,
    tasksDir: string,
  ): Promise<TaskMarkdown> {
    const id = crypto.randomUUID().slice(0, 8);
    const now = new Date().toISOString();

    const task: TaskMarkdown = {
      id,
      source_line: `[packet:${packet.packetId}] ${packet.objective.title}`,
      source_repo_path: packet.repo.path,
      source_ambient_task_id: packet.provenance.taskId,
      source_type: "ambient",
      required_tools: [...packet.tools.allow],
      required_filesystem: packet.permissions.filesystem,
      required_network: packet.permissions.network,
      required_git: packet.permissions.git,
      state: "unclaimed",
      mode: "ai",
      repo: this.sanitizeRepoDir(packet.repo.path),
      host: packet.executionTarget === "remote" ? "remote" : "",
      agent: selectTaskAgentFromPacket(packet),
      priority: 0,
      created_at: now,
      updated_at: now,
      workspace: "",
      branch: packet.repo.branch ?? "",
      blocked_by: [],
      retry_count: 0,
      lease_token: null,
    };

    const filePath = join(tasksDir, `task-${id}.md`);
    await this.writeTask(filePath, task, this.buildTaskPacketBody(packet));
    return task;
  }
}
