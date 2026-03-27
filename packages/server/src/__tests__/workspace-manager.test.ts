import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TaskMarkdown } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceManager } from "../workspace-manager.js";

describe("WorkspaceManager", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "symphony-ws-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const makeTask = (overrides?: Partial<TaskMarkdown>): TaskMarkdown => ({
    id: "abc12345",
    source_line: "Fix bug @repo:my-app @ai",
    state: "unclaimed",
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
    ...overrides,
  });

  describe("createWorkspace", () => {
    it("should create a workspace directory", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask();

      const result = await manager.createWorkspace(task);
      expect(result.created).toBe(true);
      expect(result.path).toContain("my-app");
      expect(result.path).toContain("task-abc12345");

      // Verify directory exists
      await expect(access(result.path)).resolves.not.toThrow();
    });

    it("should use 'default' when repo is empty", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask({ repo: "" });

      const result = await manager.createWorkspace(task);
      expect(result.path).toContain("default");
    });

    it("should run after_create hook if configured", async () => {
      const manager = new WorkspaceManager({
        root: tempDir,
        hooks: {
          after_create: "echo created",
          timeout_ms: 5000,
        },
      });
      const task = makeTask();

      const result = await manager.createWorkspace(task);
      expect(result.created).toBe(true);
    });
  });

  describe("removeWorkspace", () => {
    it("should remove an existing workspace directory", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask();

      await manager.createWorkspace(task);
      await manager.removeWorkspace(task);

      // Verify directory no longer exists
      await expect(
        access(join(tempDir, "my-app", "task-abc12345")),
      ).rejects.toThrow();
    });

    it("should not throw when workspace does not exist", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask({ id: "nonexistent" });

      await expect(manager.removeWorkspace(task)).resolves.not.toThrow();
    });
  });

  describe("runHook", () => {
    it("should execute a shell command and return output", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const result = await manager.runHook("echo hello", tempDir, 5000);
      expect(result.stdout.trim()).toBe("hello");
    });

    it("should capture stderr", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const result = await manager.runHook("echo error >&2", tempDir, 5000);
      expect(result.stderr.trim()).toBe("error");
    });

    it("should reject on timeout", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      await expect(manager.runHook("sleep 10", tempDir, 100)).rejects.toThrow();
    });
  });

  describe("path safety", () => {
    it("should reject paths outside workspace root", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask({ repo: "../../etc" });

      await expect(manager.createWorkspace(task)).rejects.toThrow(
        "Path safety violation",
      );
    });

    it("should reject deep path traversal attack", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask({ repo: "../../../etc" });

      await expect(manager.createWorkspace(task)).rejects.toThrow(
        "Path safety violation",
      );
    });

    it("should safely normalize task IDs with special characters", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask({ id: "task with spaces & special!@#" });

      const result = await manager.createWorkspace(task);
      expect(result.created).toBe(true);

      const resolved = join(
        tempDir,
        "my-app",
        "task-task with spaces & special!@#",
      );
      expect(result.path).toBe(resolved);

      // Path must still be within root
      expect(result.path.startsWith(tempDir)).toBe(true);
    });
  });

  describe("edge cases", () => {
    it("should return created: false when workspace already exists", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask();

      const first = await manager.createWorkspace(task);
      expect(first.created).toBe(true);

      const second = await manager.createWorkspace(task);
      expect(second.created).toBe(false);
      expect(second.path).toBe(first.path);
    });

    it("should throw timeout error when hook exceeds timeout_ms via createWorkspace", async () => {
      const manager = new WorkspaceManager({
        root: tempDir,
        hooks: {
          after_create: "sleep 10",
          timeout_ms: 100,
        },
      });
      const task = makeTask();

      await expect(manager.createWorkspace(task)).rejects.toThrow();
    });

    it("should throw error when hook script exits with non-zero code", async () => {
      const manager = new WorkspaceManager({
        root: tempDir,
        hooks: {
          after_create: "exit 1",
          timeout_ms: 5000,
        },
      });
      const task = makeTask();

      await expect(manager.createWorkspace(task)).rejects.toThrow();
    });

    it("should safely complete when removing non-existent workspace path", async () => {
      const manager = new WorkspaceManager({ root: tempDir });
      const task = makeTask({ id: "does-not-exist-at-all" });

      await expect(manager.removeWorkspace(task)).resolves.not.toThrow();
    });
  });
});
