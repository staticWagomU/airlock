import { describe, it, expect } from "vitest";
import type { TaskMarkdown, WorkerInfo } from "@symphony/shared";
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
    ...overrides,
  };
}

function makeWorker(
  overrides: Partial<WorkerInfo> = {},
): WorkerInfo {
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

/** Create a minimal mock WorkerRegistry with only getWorkersForHost. */
function mockRegistry(
  workersForHost: WorkerInfo[],
): WorkerRegistry {
  return {
    getWorkersForHost: () => workersForHost,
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
      const result = resolveDispatchTarget(
        task,
        "desktop",
        mockRegistry([]),
      );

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
  });
});
