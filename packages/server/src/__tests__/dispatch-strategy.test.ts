import type { TaskMarkdown, WorkerInfo } from "@symphony/shared";
import { describe, expect, it } from "vitest";
import { resolveDispatchTarget } from "../dispatch-strategy.js";
import type { WorkerRegistry } from "../worker-registry.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTask(overrides: Partial<TaskMarkdown> = {}): TaskMarkdown {
  return {
    id: "task-001",
    source_line: "fix the login bug",
    state: "queued",
    mode: "ai",
    repo: "my-repo",
    host: "",
    agent: "claude",
    priority: 50,
    created_at: "2026-03-30T00:00:00.000Z",
    updated_at: "2026-03-30T00:00:00.000Z",
    workspace: "/tmp/ws",
    branch: "main",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
    required_filesystem: undefined,
    required_network: undefined,
    required_git: undefined,
    required_tools: undefined,
    ...overrides,
  };
}

function makeWorker(overrides: Partial<WorkerInfo> = {}): WorkerInfo {
  return {
    workerId: "w-001",
    hostname: "macbook",
    capabilities: ["claude"],
    maxConcurrent: 2,
    registeredAt: "2026-03-30T00:00:00.000Z",
    lastHeartbeatAt: "2026-03-30T00:00:00.000Z",
    status: "active",
    ...overrides,
  };
}

/** Create a minimal mock WorkerRegistry with getWorkersForHost/getActiveWorkers. */
function mockRegistry(
  workersForHost: WorkerInfo[],
  activeWorkers: WorkerInfo[] = workersForHost,
): WorkerRegistry {
  return {
    getWorkersForHost: () => workersForHost,
    getActiveWorkers: () => activeWorkers,
  } as unknown as WorkerRegistry;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("resolveDispatchTarget", () => {
  describe("local dispatch", () => {
    it("returns local when task.host is empty string", () => {
      const task = makeTask({ host: "" });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([]));

      expect(result).toEqual({ type: "local" });
    });

    it("returns local when task.host matches localHostname", () => {
      const task = makeTask({ host: "desktop" });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([]));

      expect(result).toEqual({ type: "local" });
    });

    it("returns local when registry is null", () => {
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(task, "desktop", null);

      expect(result).toEqual({ type: "local" });
    });

    it("returns local when registry is undefined", () => {
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(task, "desktop", undefined);

      expect(result).toEqual({ type: "local" });
    });
  });

  describe("remote dispatch", () => {
    it("returns remote with workerId when an active worker exists for the host", () => {
      const worker = makeWorker({
        workerId: "w-macbook-1",
        hostname: "macbook",
        status: "active",
      });
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([worker]),
      );

      expect(result).toEqual({ type: "remote", workerId: "w-macbook-1" });
    });

    it("selects the active worker when mixed with draining workers", () => {
      const drainingWorker = makeWorker({
        workerId: "w-drain-1",
        hostname: "macbook",
        status: "draining",
      });
      const activeWorker = makeWorker({
        workerId: "w-active-1",
        hostname: "macbook",
        status: "active",
      });
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([drainingWorker, activeWorker]),
      );

      expect(result).toEqual({ type: "remote", workerId: "w-active-1" });
    });

    it("uses any active worker when task.host is synthetic remote", () => {
      const worker = makeWorker({
        workerId: "w-any-1",
        hostname: "desktop-remote-1",
        status: "active",
      });
      const task = makeTask({ host: "remote" });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([], [worker]));

      expect(result).toEqual({ type: "remote", workerId: "w-any-1" });
    });

    it("filters remote workers by task.agent capability", () => {
      const unsupported = makeWorker({
        workerId: "w-unsupported",
        hostname: "remote-host",
        capabilities: ["claude-code"],
      });
      const supported = makeWorker({
        workerId: "w-supported",
        hostname: "remote-host",
        capabilities: ["codex"],
      });
      const task = makeTask({ host: "remote", agent: "codex" });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([], [unsupported, supported]),
      );

      expect(result).toEqual({ type: "remote", workerId: "w-supported" });
    });

    it("supports legacy claude agent name against claude-code capability", () => {
      const worker = makeWorker({
        workerId: "w-claude",
        hostname: "macbook",
        capabilities: ["claude-code"],
      });
      const task = makeTask({ host: "macbook", agent: "claude" });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([worker]));

      expect(result).toEqual({ type: "remote", workerId: "w-claude" });
    });

    it("filters workers by required network/git/filesystem capabilities", () => {
      const underpowered = makeWorker({
        workerId: "w-underpowered",
        hostname: "remote-host",
        capabilities: ["codex", "network:limited", "git:read_only", "filesystem:read_only"],
      });
      const capable = makeWorker({
        workerId: "w-capable",
        hostname: "remote-host",
        capabilities: [
          "codex",
          "network:normal",
          "git:branch_write",
          "filesystem:workspace_write",
        ],
      });
      const task = makeTask({
        host: "remote",
        agent: "codex",
        required_network: "normal",
        required_git: "branch_write",
        required_filesystem: "workspace_write",
      });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([], [underpowered, capable]),
      );

      expect(result).toEqual({ type: "remote", workerId: "w-capable" });
    });

    it("filters workers by required tools", () => {
      const shellOnly = makeWorker({
        workerId: "w-shell-only",
        hostname: "remote-host",
        capabilities: ["shell", "network:normal", "git:branch_write", "filesystem:workspace_write"],
      });
      const shellAndTests = makeWorker({
        workerId: "w-shell-tests",
        hostname: "remote-host",
        capabilities: [
          "shell",
          "tests",
          "network:normal",
          "git:branch_write",
          "filesystem:workspace_write",
        ],
      });
      const task = makeTask({
        host: "remote",
        agent: "",
        required_tools: ["shell", "tests"],
      });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([], [shellOnly, shellAndTests]),
      );

      expect(result).toEqual({ type: "remote", workerId: "w-shell-tests" });
    });
  });

  describe("null (no available worker)", () => {
    it("returns null when all workers for the host are draining", () => {
      const drainingWorker = makeWorker({
        workerId: "w-drain-1",
        hostname: "macbook",
        status: "draining",
      });
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([drainingWorker]),
      );

      expect(result).toBeNull();
    });

    it("returns null when no workers are registered for the host", () => {
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([]));

      expect(result).toBeNull();
    });

    it("returns null when all workers for the host are disconnected", () => {
      const disconnected1 = makeWorker({
        workerId: "w-dc-1",
        hostname: "macbook",
        status: "disconnected",
      });
      const disconnected2 = makeWorker({
        workerId: "w-dc-2",
        hostname: "macbook",
        status: "disconnected",
      });
      const task = makeTask({ host: "macbook" });
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([disconnected1, disconnected2]),
      );

      expect(result).toBeNull();
    });

    it("returns null when no active worker supports the task agent", () => {
      const worker = makeWorker({
        workerId: "w-claude-only",
        hostname: "macbook",
        capabilities: ["claude-code"],
      });
      const task = makeTask({ host: "macbook", agent: "codex" });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([worker]));

      expect(result).toBeNull();
    });

    it("returns null when workers do not satisfy required permissions", () => {
      const worker = makeWorker({
        workerId: "w-limited",
        hostname: "macbook",
        capabilities: ["codex", "network:limited", "git:read_only", "filesystem:read_only"],
      });
      const task = makeTask({
        host: "macbook",
        agent: "codex",
        required_network: "normal",
      });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([worker]));

      expect(result).toBeNull();
    });

    it("returns null when workers lack required tools", () => {
      const worker = makeWorker({
        workerId: "w-shell-only",
        hostname: "macbook",
        capabilities: ["shell", "network:normal", "git:branch_write", "filesystem:workspace_write"],
      });
      const task = makeTask({
        host: "macbook",
        required_tools: ["shell", "tests"],
      });
      const result = resolveDispatchTarget(task, "desktop", mockRegistry([worker]));

      expect(result).toBeNull();
    });
  });
});
