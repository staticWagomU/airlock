import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type InboxEntry,
  isValidTransition,
  type TaskMarkdown,
  type TaskState,
  taskMarkdownSchema,
} from "@symphony/shared";
import * as yaml from "js-yaml";

/**
 * Manages task markdown files with YAML frontmatter.
 */
export class TaskMarkdownManager {
  /**
   * Read a task markdown file and parse its frontmatter.
   */
  async readTask(filePath: string): Promise<TaskMarkdown> {
    const content = await readFile(filePath, "utf-8");
    const { frontMatter } = splitFrontMatter(content);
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
      state: "pending_triage",
      mode: entry.mode ?? "human",
      repo: entry.repo ?? "",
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
}

/**
 * Split a markdown file content into frontmatter and body.
 */
function splitFrontMatter(content: string): {
  frontMatter: string;
  body: string;
} {
  const match = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid frontmatter format: missing --- delimiters");
  }
  return {
    frontMatter: match[1],
    body: match[2].trim(),
  };
}
