import type {
  ExecutionArtifacts,
  WorkerConfig,
  WorkerHeartbeat,
  WorkerRegister,
  WorkerTaskComplete,
  WorkerTaskFailed,
  WorkerTaskProgress,
} from "@symphony/shared";
import { describe, expect, it, vi } from "vitest";
import type { LeaseManager } from "../lease-manager.js";
import {
  WorkerMessageHandler,
  type WorkerMessageHandlerCallbacks,
} from "../worker-message-handler.js";
import type { WorkerRegistry } from "../worker-registry.js";

// --- Factories ---

function createMockRegistry() {
  return {
    heartbeat: vi.fn().mockReturnValue(true),
  } as unknown as WorkerRegistry;
}

function createMockLeaseManager(valid = true) {
  return {
    validate: vi.fn().mockReturnValue(valid),
    renew: vi.fn().mockReturnValue(true),
    revoke: vi.fn().mockReturnValue(true),
  } as unknown as LeaseManager;
}

const workerConfig: WorkerConfig = {
  heartbeatIntervalMs: 30000,
  leaseTtlMs: 300000,
  leaseRenewalMarginMs: 60000,
};

function createHandler(
  overrides: {
    registry?: WorkerRegistry;
    leaseManager?: LeaseManager;
    callbacks?: WorkerMessageHandlerCallbacks;
  } = {},
) {
  const registry = overrides.registry ?? createMockRegistry();
  const leaseManager = overrides.leaseManager ?? createMockLeaseManager();
  const callbacks = overrides.callbacks ?? {};
  const handler = new WorkerMessageHandler(
    registry,
    leaseManager,
    workerConfig,
    callbacks,
  );
  return { handler, registry, leaseManager, callbacks };
}

// --- Tests ---

describe("WorkerMessageHandler", () => {
  // ============================================================
  // worker-heartbeat
  // ============================================================
  describe("worker-heartbeat", () => {
    it("registry.heartbeat が呼ばれること", () => {
      const { handler, registry } = createHandler();
      const msg: WorkerHeartbeat = {
        type: "worker-heartbeat",
        workerId: "w1",
        leaseTokens: [],
        runningTaskIds: [],
      };

      handler.handle("w1", msg);

      expect(registry.heartbeat).toHaveBeenCalledWith("w1");
    });

    it("message.leaseTokens の各トークンに対して leaseManager.renew が呼ばれること", () => {
      const { handler, leaseManager } = createHandler();
      const msg: WorkerHeartbeat = {
        type: "worker-heartbeat",
        workerId: "w1",
        leaseTokens: ["tok-a", "tok-b", "tok-c"],
        runningTaskIds: ["t1", "t2", "t3"],
      };

      handler.handle("w1", msg);

      expect(leaseManager.renew).toHaveBeenCalledTimes(3);
      expect(leaseManager.renew).toHaveBeenCalledWith("tok-a");
      expect(leaseManager.renew).toHaveBeenCalledWith("tok-b");
      expect(leaseManager.renew).toHaveBeenCalledWith("tok-c");
    });

    it("null を返すこと", () => {
      const { handler } = createHandler();
      const msg: WorkerHeartbeat = {
        type: "worker-heartbeat",
        workerId: "w1",
        leaseTokens: ["tok-a"],
        runningTaskIds: ["t1"],
      };

      const result = handler.handle("w1", msg);

      expect(result).toBeNull();
    });
  });

  // ============================================================
  // worker-task-complete
  // ============================================================
  describe("worker-task-complete", () => {
    const baseMsg: WorkerTaskComplete = {
      type: "worker-task-complete",
      leaseToken: "lease-1",
      taskId: "task-1",
      result: "succeeded",
      tokenUsage: { input: 100, output: 50, total: 150 },
      message: "All tests passed",
    };

    it("有効なリーストークン → leaseManager.revoke + onTaskComplete + null 返却", () => {
      const onTaskComplete = vi.fn();
      const { handler, leaseManager } = createHandler({
        callbacks: { onTaskComplete },
      });

      const result = handler.handle("w1", baseMsg);

      expect(leaseManager.validate).toHaveBeenCalledWith("lease-1", "task-1");
      expect(leaseManager.revoke).toHaveBeenCalledWith("lease-1");
      expect(onTaskComplete).toHaveBeenCalledWith(
        "task-1",
        "succeeded",
        "All tests passed",
        undefined,
      );
      expect(result).toBeNull();
    });

    it("無効なリーストークン → lease-revoked メッセージを返す", () => {
      const leaseManager = createMockLeaseManager(false);
      const onTaskComplete = vi.fn();
      const { handler } = createHandler({
        leaseManager,
        callbacks: { onTaskComplete },
      });

      const result = handler.handle("w1", baseMsg);

      expect(result).toEqual({
        type: "lease-revoked",
        leaseToken: "lease-1",
        taskId: "task-1",
        reason: "Lease is invalid or expired",
      });
      expect(leaseManager.revoke).not.toHaveBeenCalled();
      expect(onTaskComplete).not.toHaveBeenCalled();
    });

    it("callbacks.onTaskComplete に result と message が渡されること", () => {
      const onTaskComplete = vi.fn();
      const { handler } = createHandler({
        callbacks: { onTaskComplete },
      });
      const msgWithFailed: WorkerTaskComplete = {
        ...baseMsg,
        result: "failed",
        message: "Lint errors",
      };

      handler.handle("w1", msgWithFailed);

      expect(onTaskComplete).toHaveBeenCalledWith(
        "task-1",
        "failed",
        "Lint errors",
        undefined,
      );
    });

    it("message が undefined の場合でも onTaskComplete が呼ばれること", () => {
      const onTaskComplete = vi.fn();
      const { handler } = createHandler({
        callbacks: { onTaskComplete },
      });
      const msgNoMessage: WorkerTaskComplete = {
        type: "worker-task-complete",
        leaseToken: "lease-1",
        taskId: "task-1",
        result: "succeeded",
        tokenUsage: { input: 10, output: 5, total: 15 },
      };

      handler.handle("w1", msgNoMessage);

      expect(onTaskComplete).toHaveBeenCalledWith(
        "task-1",
        "succeeded",
        undefined,
        undefined,
      );
    });

    it("artifacts が含まれる場合 onTaskComplete に渡されること", () => {
      const onTaskComplete = vi.fn();
      const { handler } = createHandler({
        callbacks: { onTaskComplete },
      });
      const artifacts: ExecutionArtifacts = {
        patchRef: "abc123",
        verificationResults: [
          { name: "tests", status: "passed", details: "5 passed" },
        ],
        followUps: ["Add more tests"],
      };
      const msg: WorkerTaskComplete = {
        type: "worker-task-complete",
        leaseToken: "lease-1",
        taskId: "task-1",
        result: "succeeded",
        tokenUsage: { input: 100, output: 50, total: 150 },
        message: "Done",
        artifacts,
      };

      handler.handle("w1", msg);

      expect(onTaskComplete).toHaveBeenCalledWith(
        "task-1",
        "succeeded",
        "Done",
        artifacts,
      );
    });
  });

  // ============================================================
  // worker-task-failed
  // ============================================================
  describe("worker-task-failed", () => {
    const baseMsg: WorkerTaskFailed = {
      type: "worker-task-failed",
      leaseToken: "lease-2",
      taskId: "task-2",
      error: "Process exited with code 1",
      phase: "streaming_turn",
    };

    it("有効なリーストークン → leaseManager.revoke + onTaskFailed + null", () => {
      const onTaskFailed = vi.fn();
      const { handler, leaseManager } = createHandler({
        callbacks: { onTaskFailed },
      });

      const result = handler.handle("w1", baseMsg);

      expect(leaseManager.validate).toHaveBeenCalledWith("lease-2", "task-2");
      expect(leaseManager.revoke).toHaveBeenCalledWith("lease-2");
      expect(onTaskFailed).toHaveBeenCalledWith(
        "task-2",
        "Process exited with code 1",
        "streaming_turn",
      );
      expect(result).toBeNull();
    });

    it("無効なリーストークン → lease-revoked メッセージを返す", () => {
      const leaseManager = createMockLeaseManager(false);
      const onTaskFailed = vi.fn();
      const { handler } = createHandler({
        leaseManager,
        callbacks: { onTaskFailed },
      });

      const result = handler.handle("w1", baseMsg);

      expect(result).toEqual({
        type: "lease-revoked",
        leaseToken: "lease-2",
        taskId: "task-2",
        reason: "Lease is invalid or expired",
      });
      expect(leaseManager.revoke).not.toHaveBeenCalled();
      expect(onTaskFailed).not.toHaveBeenCalled();
    });

    it("callbacks.onTaskFailed に error と phase が渡されること", () => {
      const onTaskFailed = vi.fn();
      const { handler } = createHandler({
        callbacks: { onTaskFailed },
      });
      const msgInit: WorkerTaskFailed = {
        ...baseMsg,
        error: "Init failed",
        phase: "initializing_session",
      };

      handler.handle("w1", msgInit);

      expect(onTaskFailed).toHaveBeenCalledWith(
        "task-2",
        "Init failed",
        "initializing_session",
      );
    });
  });

  // ============================================================
  // worker-task-progress
  // ============================================================
  describe("worker-task-progress", () => {
    const baseMsg: WorkerTaskProgress = {
      type: "worker-task-progress",
      leaseToken: "lease-3",
      taskId: "task-3",
      message: "Running tests...",
    };

    it("有効なリーストークン → onTaskProgress コールバック + null（revoke しない）", () => {
      const onTaskProgress = vi.fn();
      const { handler, leaseManager } = createHandler({
        callbacks: { onTaskProgress },
      });

      const result = handler.handle("w1", baseMsg);

      expect(leaseManager.validate).toHaveBeenCalledWith("lease-3", "task-3");
      expect(leaseManager.revoke).not.toHaveBeenCalled();
      expect(onTaskProgress).toHaveBeenCalledWith("task-3", "Running tests...");
      expect(result).toBeNull();
    });

    it("無効なリーストークン → lease-revoked メッセージを返す", () => {
      const leaseManager = createMockLeaseManager(false);
      const onTaskProgress = vi.fn();
      const { handler } = createHandler({
        leaseManager,
        callbacks: { onTaskProgress },
      });

      const result = handler.handle("w1", baseMsg);

      expect(result).toEqual({
        type: "lease-revoked",
        leaseToken: "lease-3",
        taskId: "task-3",
        reason: "Lease is invalid or expired",
      });
      expect(onTaskProgress).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // worker-register
  // ============================================================
  describe("worker-register", () => {
    it("null を返すこと（WsServer の責務）", () => {
      const { handler } = createHandler();
      const msg: WorkerRegister = {
        type: "worker-register",
        hostname: "desktop-1",
        capabilities: ["claude-code"],
        maxConcurrent: 2,
      };

      const result = handler.handle("w1", msg);

      expect(result).toBeNull();
    });
  });
});
