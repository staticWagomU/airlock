import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetryManager, type RetryManagerDeps } from "../retry-manager.js";

function createDeps(overrides?: Partial<RetryManagerDeps>): RetryManagerDeps {
  return {
    maxRetryBackoffMs: 300_000,
    fetchTask: vi.fn().mockResolvedValue(undefined),
    isActiveState: vi.fn().mockReturnValue(true),
    hasAvailableSlot: vi.fn().mockReturnValue(true),
    dispatch: vi.fn().mockResolvedValue(undefined),
    releaseClaim: vi.fn(),
    ...overrides,
  };
}

describe("RetryManager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("scheduleWithBackoff", () => {
    it("failure リトライで attempt count がインクリメントされる", () => {
      const deps = createDeps();
      const manager = new RetryManager(deps);
      const taskId = "task-1";
      const identifier = "id-1";

      // 1回目の failure リトライ
      manager.scheduleWithBackoff(taskId, identifier, "some error", false);
      expect(manager.getHistoryCount(taskId)).toBe(1);

      // 2回目の failure リトライ
      manager.scheduleWithBackoff(taskId, identifier, "some error", false);
      expect(manager.getHistoryCount(taskId)).toBe(2);
    });

    it("continuation リトライでは履歴に関係なく attempt=1 になる", () => {
      const deps = createDeps();
      const manager = new RetryManager(deps);
      const taskId = "task-2";
      const identifier = "id-2";

      // 事前に履歴を 5 に設定
      manager.setHistoryCount(taskId, 5);

      // continuation リトライ
      manager.scheduleWithBackoff(taskId, identifier, null, true);

      // attempt=1 にリセットされる（5 からインクリメントされない）
      expect(manager.getHistoryCount(taskId)).toBe(1);
    });
  });
});
