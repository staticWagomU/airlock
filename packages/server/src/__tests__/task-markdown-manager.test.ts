import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InboxEntry, TaskMarkdown, TaskPacket } from "@symphony/shared";
import { isValidTransition } from "@symphony/shared";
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
    source_repo_path: "/Users/test/dev/my-app",
    required_tools: undefined,
    required_filesystem: undefined,
    required_network: undefined,
    required_git: undefined,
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
      expect(readBack.source_repo_path).toBe("/Users/test/dev/my-app");
    });
  });

  describe("updateTaskState", () => {
    it("should update the state field", async () => {
      const filePath = join(tempDir, "task-update.md");
      await manager.writeTask(filePath, sampleTask, "Body text");

      // pending_triage -> awaiting_decision is a valid transition
      await manager.updateTaskState(filePath, "awaiting_decision");

      const readBack = await manager.readTask(filePath);
      expect(readBack.state).toBe("awaiting_decision");
    });

    it("should update the updated_at timestamp", async () => {
      const filePath = join(tempDir, "task-timestamp.md");
      await manager.writeTask(filePath, sampleTask);
      const beforeUpdate = await manager.readTask(filePath);

      // Small delay to ensure timestamp difference
      await new Promise((r) => setTimeout(r, 10));
      // pending_triage -> awaiting_decision is a valid transition
      await manager.updateTaskState(filePath, "awaiting_decision");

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

  describe("createTaskFromTaskPacket", () => {
    it("should create an unclaimed AI task from a packet", async () => {
      const packet: TaskPacket = {
        packetId: "packet-1",
        boundary: "work",
        requester: "work_crew",
        executionTarget: "remote",
        repo: {
          path: "/Users/test/dev/repo-name",
          branch: "feature/ambient",
        },
        objective: {
          title: "Investigate repo",
          description: "Investigate relevant files",
          successCriteria: ["find entry point"],
        },
        context: {
          summary: "Need implementation context",
          relevantFacts: ["Slack thread mentions config"],
          relatedLinks: ["https://example.com/task/1"],
        },
        memoryRefs: {
          shortTerm: [],
          longTerm: [],
        },
        permissions: {
          filesystem: "workspace_write",
          network: "limited",
          git: "branch_write",
          externalComms: "forbidden",
        },
        tools: {
          allow: ["codex"],
        },
        outputs: {
          requirePatch: true,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "ambient-1",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      };

      const task = await manager.createTaskFromTaskPacket(packet, tempDir);
      expect(task.state).toBe("unclaimed");
      expect(task.mode).toBe("ai");
      expect(task.repo).toBe("repo-name");
      expect(task.source_repo_path).toBe("/Users/test/dev/repo-name");
      expect(task.required_tools).toEqual(["codex"]);
      expect(task.required_filesystem).toBe("workspace_write");
      expect(task.required_network).toBe("limited");
      expect(task.required_git).toBe("branch_write");
      expect(task.host).toBe("remote");
      expect(task.agent).toBe("codex");
      expect(task.branch).toBe("feature/ambient");

      const filePath = join(tempDir, `task-${task.id}.md`);
      const content = await manager.readTask(filePath);
      expect(content.id).toBe(task.id);
      const rawFile = await readFile(filePath, "utf-8");
      expect(rawFile).toContain("- filesystem: workspace_write");
      expect(rawFile).toContain("- network: limited");
      expect(rawFile).toContain("- git: branch_write");
      expect(rawFile).toContain("- require_patch: true");
      expect(rawFile).toContain("- require_test_results: false");
    });
  });

  describe("readTask edge cases", () => {
    it("should throw error for nonexistent file", async () => {
      const nonexistent = join(tempDir, "nonexistent.md");
      await expect(manager.readTask(nonexistent)).rejects.toThrow();
    });

    it("should throw error for file without frontmatter", async () => {
      const filePath = join(tempDir, "no-frontmatter.md");
      await writeFile(filePath, "Just a body without frontmatter\n", "utf-8");
      await expect(manager.readTask(filePath)).rejects.toThrow(
        "Invalid frontmatter format",
      );
    });
  });

  describe("updateTaskState edge cases", () => {
    it("should reject invalid state transitions using isValidTransition", async () => {
      const filePath = join(tempDir, "task-transition.md");
      await manager.writeTask(filePath, sampleTask, "Body");

      // sampleTask.state is "pending_triage" - only valid transition is "awaiting_decision"
      // "done" is not a valid transition from "pending_triage"
      expect(isValidTransition("pending_triage", "done")).toBe(false);

      await expect(manager.updateTaskState(filePath, "done")).rejects.toThrow();
    });
  });

  describe("listTasks edge cases", () => {
    it("should return empty array for empty directory", async () => {
      const emptyDir = join(tempDir, "empty");
      await mkdir(emptyDir);
      const tasks = await manager.listTasks(emptyDir);
      expect(tasks).toEqual([]);
    });

    it("should skip .md files whose frontmatter does not match task schema", async () => {
      // Write a valid task
      await manager.writeTask(
        join(tempDir, "task-good.md"),
        sampleTask,
        "Good task",
      );
      // Write an .md file with valid frontmatter but not matching task schema
      await writeFile(
        join(tempDir, "not-a-task.md"),
        "---\ntitle: Just a note\nauthor: someone\n---\nSome content\n",
        "utf-8",
      );
      const tasks = await manager.listTasks(tempDir);
      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe(sampleTask.id);
    });
  });

  describe("reassignTask", () => {
    it("should change mode and reset state to pending_triage for unclaimed task", async () => {
      const filePath = join(tempDir, "task-reassign.md");
      const task: TaskMarkdown = {
        ...sampleTask,
        id: "reassign1",
        state: "unclaimed",
        mode: "human",
      };
      await manager.writeTask(filePath, task, "Some task");

      await manager.reassignTask(filePath, "ai");

      const readBack = await manager.readTask(filePath);
      expect(readBack.state).toBe("pending_triage");
      expect(readBack.mode).toBe("ai");
    });

    it("should change mode from ai to human", async () => {
      const filePath = join(tempDir, "task-reassign-h.md");
      const task: TaskMarkdown = {
        ...sampleTask,
        id: "reassign2",
        state: "unclaimed",
        mode: "ai",
      };
      await manager.writeTask(filePath, task, "Some task");

      await manager.reassignTask(filePath, "human");

      const readBack = await manager.readTask(filePath);
      expect(readBack.state).toBe("pending_triage");
      expect(readBack.mode).toBe("human");
    });

    it("should update updated_at timestamp", async () => {
      const filePath = join(tempDir, "task-reassign-ts.md");
      const task: TaskMarkdown = {
        ...sampleTask,
        id: "reassign3",
        state: "unclaimed",
        mode: "human",
      };
      await manager.writeTask(filePath, task, "Some task");
      const before = await manager.readTask(filePath);

      await new Promise((r) => setTimeout(r, 10));
      await manager.reassignTask(filePath, "ai");

      const after = await manager.readTask(filePath);
      expect(new Date(after.updated_at).getTime()).toBeGreaterThan(
        new Date(before.updated_at).getTime(),
      );
    });

    it("should reject reassign from non-unclaimed state", async () => {
      const filePath = join(tempDir, "task-reassign-bad.md");
      const task: TaskMarkdown = {
        ...sampleTask,
        id: "reassign4",
        state: "running",
        mode: "ai",
      };
      await manager.writeTask(filePath, task, "Running task");

      await expect(manager.reassignTask(filePath, "human")).rejects.toThrow();
    });

    it("should preserve body content after reassign", async () => {
      const filePath = join(tempDir, "task-reassign-body.md");
      const task: TaskMarkdown = {
        ...sampleTask,
        id: "reassign5",
        state: "unclaimed",
        mode: "human",
      };
      const body = "Detailed description of the task";
      await manager.writeTask(filePath, task, body);

      await manager.reassignTask(filePath, "ai");

      const content = await import("node:fs/promises").then((fs) =>
        fs.readFile(filePath, "utf-8"),
      );
      expect(content).toContain(body);
    });
  });

  describe("createTaskFromInboxEntry edge cases", () => {
    it("should generate unique IDs for multiple tasks from the same entry", async () => {
      const entry: InboxEntry = {
        description: "Duplicate test",
        repo: "repo",
        mode: "ai",
        raw: "Duplicate test @repo:repo @ai",
      };

      const task1 = await manager.createTaskFromInboxEntry(entry, tempDir);
      const task2 = await manager.createTaskFromInboxEntry(entry, tempDir);
      expect(task1.id).not.toBe(task2.id);
    });
  });

  describe("source_type population", () => {
    it("should set source_type to 'inbox' when creating from InboxEntry", async () => {
      const entry: InboxEntry = {
        description: "Test inbox source type",
        repo: "test-repo",
        mode: "ai",
        raw: "Test inbox source type @repo:test-repo @ai",
      };

      const task = await manager.createTaskFromInboxEntry(entry, tempDir);
      expect(task.source_type).toBe("inbox");
    });

    it("should set source_type to 'ambient' when creating from TaskPacket", async () => {
      const packet: TaskPacket = {
        packetId: "packet-src-type",
        boundary: "work",
        requester: "work_crew",
        executionTarget: "local",
        repo: { path: "/Users/test/dev/my-repo" },
        objective: {
          title: "Test source type",
          description: "Verify source_type is set",
          successCriteria: [],
        },
        context: {
          summary: "Testing source_type field",
          relevantFacts: [],
          relatedLinks: [],
        },
        memoryRefs: { shortTerm: [], longTerm: [] },
        permissions: {
          filesystem: "workspace_write",
          network: "none",
          git: "branch_write",
          externalComms: "forbidden",
        },
        tools: { allow: ["claude_code"] },
        outputs: {
          requirePatch: false,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "ambient-source-type-test",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      };

      const task = await manager.createTaskFromTaskPacket(packet, tempDir);
      expect(task.source_type).toBe("ambient");
    });

    it("should persist source_type through write/read cycle", async () => {
      const entry: InboxEntry = {
        description: "Persist test",
        raw: "Persist test",
        mode: "ai",
      };

      const task = await manager.createTaskFromInboxEntry(entry, tempDir);
      const filePath = join(tempDir, `task-${task.id}.md`);
      const readBack = await manager.readTask(filePath);
      expect(readBack.source_type).toBe("inbox");
    });
  });

  describe("source_ambient_task_id population", () => {
    it("should set source_ambient_task_id from packet provenance.taskId", async () => {
      const packet: TaskPacket = {
        packetId: "packet-backref",
        boundary: "work",
        requester: "work_crew",
        executionTarget: "local",
        repo: { path: "/Users/test/dev/backref-repo" },
        objective: {
          title: "Test back-reference",
          description: "Verify source_ambient_task_id is populated",
          successCriteria: [],
        },
        context: {
          summary: "Testing back-reference",
          relevantFacts: [],
          relatedLinks: [],
        },
        memoryRefs: { shortTerm: [], longTerm: [] },
        permissions: {
          filesystem: "workspace_write",
          network: "none",
          git: "branch_write",
          externalComms: "forbidden",
        },
        tools: { allow: ["claude_code"] },
        outputs: {
          requirePatch: false,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "ambient-backref-123",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      };

      const task = await manager.createTaskFromTaskPacket(packet, tempDir);
      expect(task.source_ambient_task_id).toBe("ambient-backref-123");
    });

    it("should persist source_ambient_task_id through write/read cycle", async () => {
      const packet: TaskPacket = {
        packetId: "packet-persist-backref",
        boundary: "private",
        requester: "private_crew",
        executionTarget: "local",
        repo: { path: "/Users/test/dev/persist-repo" },
        objective: {
          title: "Persist back-reference",
          description: "Verify persistence",
          successCriteria: [],
        },
        context: {
          summary: "Persistence test",
          relevantFacts: [],
          relatedLinks: [],
        },
        memoryRefs: { shortTerm: [], longTerm: [] },
        permissions: {
          filesystem: "read_only",
          network: "none",
          git: "read_only",
          externalComms: "forbidden",
        },
        tools: { allow: ["shell"] },
        outputs: {
          requirePatch: false,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "ambient-persist-456",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      };

      const task = await manager.createTaskFromTaskPacket(packet, tempDir);
      const filePath = join(tempDir, `task-${task.id}.md`);
      const readBack = await manager.readTask(filePath);
      expect(readBack.source_ambient_task_id).toBe("ambient-persist-456");
    });

    it("should not set source_ambient_task_id for inbox entries", async () => {
      const entry: InboxEntry = {
        description: "No backref",
        raw: "No backref",
        mode: "human",
      };

      const task = await manager.createTaskFromInboxEntry(entry, tempDir);
      expect(task.source_ambient_task_id).toBeUndefined();
    });
  });
});
