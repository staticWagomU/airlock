import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InboxEntry, TaskMarkdown } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TaskMarkdownManager } from "../task-markdown-manager.js";

describe("TaskMarkdownManager", () => {
  let tempDir: string;
  let manager: TaskMarkdownManager;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-test-"));
    manager = new TaskMarkdownManager();
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const sampleTask: TaskMarkdown = {
    id: "abc12345",
    source_line: "Fix bug @repo:my-app @ai",
    state: "pending_triage",
    mode: "ai",
    repo: "my-app",
    host: "",
    agent: "",
    priority: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    workspace: "",
    branch: "",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
  };

  describe("writeTask and readTask", () => {
    it("should write and read a task with frontmatter", async () => {
      const filePath = join(tempDir, "task-abc12345.md");
      await manager.writeTask(filePath, sampleTask, "Fix the login bug");

      const readBack = await manager.readTask(filePath);
      expect(readBack.id).toBe("abc12345");
      expect(readBack.state).toBe("pending_triage");
      expect(readBack.mode).toBe("ai");
      expect(readBack.repo).toBe("my-app");
    });

    it("should write a task without body", async () => {
      const filePath = join(tempDir, "task-no-body.md");
      await manager.writeTask(filePath, sampleTask);

      const readBack = await manager.readTask(filePath);
      expect(readBack.id).toBe("abc12345");
    });

    it("should preserve all task fields through write/read cycle", async () => {
      const filePath = join(tempDir, "task-full.md");
      const task: TaskMarkdown = {
        ...sampleTask,
        priority: 5,
        blocked_by: ["dep1", "dep2"],
        retry_count: 3,
      };
      await manager.writeTask(filePath, task, "Some body");

      const readBack = await manager.readTask(filePath);
      expect(readBack.priority).toBe(5);
      expect(readBack.blocked_by).toEqual(["dep1", "dep2"]);
      expect(readBack.retry_count).toBe(3);
    });
  });

  describe("updateTaskState", () => {
    it("should update the state field", async () => {
      const filePath = join(tempDir, "task-update.md");
      await manager.writeTask(filePath, sampleTask, "Body text");

      await manager.updateTaskState(filePath, "unclaimed");

      const readBack = await manager.readTask(filePath);
      expect(readBack.state).toBe("unclaimed");
    });

    it("should update the updated_at timestamp", async () => {
      const filePath = join(tempDir, "task-timestamp.md");
      await manager.writeTask(filePath, sampleTask);
      const beforeUpdate = await manager.readTask(filePath);

      // Small delay to ensure timestamp difference
      await new Promise((r) => setTimeout(r, 10));
      await manager.updateTaskState(filePath, "claimed");

      const afterUpdate = await manager.readTask(filePath);
      expect(new Date(afterUpdate.updated_at).getTime()).toBeGreaterThanOrEqual(
        new Date(beforeUpdate.updated_at).getTime(),
      );
    });
  });

  describe("listTasks", () => {
    it("should list all valid task markdown files in directory", async () => {
      await manager.writeTask(
        join(tempDir, "task-001.md"),
        { ...sampleTask, id: "001" },
        "Task 1",
      );
      await manager.writeTask(
        join(tempDir, "task-002.md"),
        { ...sampleTask, id: "002" },
        "Task 2",
      );

      const tasks = await manager.listTasks(tempDir);
      expect(tasks).toHaveLength(2);
      const ids = tasks.map((t) => t.id).sort();
      expect(ids).toEqual(["001", "002"]);
    });

    it("should skip non-markdown files", async () => {
      await manager.writeTask(join(tempDir, "task-001.md"), {
        ...sampleTask,
        id: "001",
      });
      await writeFile(join(tempDir, "notes.txt"), "not a task");

      const tasks = await manager.listTasks(tempDir);
      expect(tasks).toHaveLength(1);
    });

    it("should skip invalid markdown files", async () => {
      await manager.writeTask(join(tempDir, "task-valid.md"), sampleTask);
      await writeFile(join(tempDir, "bad.md"), "---\ninvalid: true\n---\n");

      const tasks = await manager.listTasks(tempDir);
      expect(tasks).toHaveLength(1);
    });
  });

  describe("createTaskFromInboxEntry", () => {
    it("should create a new task file from an InboxEntry", async () => {
      const entry: InboxEntry = {
        description: "Fix the bug",
        repo: "my-app",
        mode: "ai",
        raw: "Fix the bug @repo:my-app @ai",
      };

      const task = await manager.createTaskFromInboxEntry(entry, tempDir);
      expect(task.id).toHaveLength(8);
      expect(task.state).toBe("pending_triage");
      expect(task.mode).toBe("ai");
      expect(task.repo).toBe("my-app");
      expect(task.source_line).toBe(entry.raw);
    });

    it("should set default mode to human when entry has no mode", async () => {
      const entry: InboxEntry = {
        description: "Review something",
        raw: "Review something",
      };

      const task = await manager.createTaskFromInboxEntry(entry, tempDir);
      expect(task.mode).toBe("human");
    });

    it("should create a readable file on disk", async () => {
      const entry: InboxEntry = {
        description: "Deploy service",
        repo: "backend",
        mode: "ai",
        raw: "Deploy service @repo:backend @ai",
      };

      const task = await manager.createTaskFromInboxEntry(entry, tempDir);
      const filePath = join(tempDir, `task-${task.id}.md`);
      const readBack = await manager.readTask(filePath);
      expect(readBack.id).toBe(task.id);
    });
  });
});
