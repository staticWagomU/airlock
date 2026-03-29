import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryTaskLock } from "../task-lock.js";

describe("InMemoryTaskLock", () => {
  let lock: InMemoryTaskLock;

  beforeEach(() => {
    lock = new InMemoryTaskLock();
  });

  describe("ロック取得/解放の基本テスト", () => {
    it("acquire() が true を返す", () => {
      expect(lock.acquire("task-1", "worker-a", 5000)).toBe(true);
    });

    it("取得後 isHeld() が true", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.isHeld("task-1")).toBe(true);
    });

    it("取得後 holder() が正しい holder を返す", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.holder("task-1")).toBe("worker-a");
    });

    it("release() が true を返す", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.release("task-1", "worker-a")).toBe(true);
    });

    it("解放後 isHeld() が false", () => {
      lock.acquire("task-1", "worker-a", 5000);
      lock.release("task-1", "worker-a");
      expect(lock.isHeld("task-1")).toBe(false);
    });

    it("解放後 holder() が null", () => {
      lock.acquire("task-1", "worker-a", 5000);
      lock.release("task-1", "worker-a");
      expect(lock.holder("task-1")).toBeNull();
    });
  });

  describe("TTL 失効テスト", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("TTL 超過で isHeld() が false を返す", () => {
      lock.acquire("task-1", "worker-a", 10);
      vi.advanceTimersByTime(11);
      expect(lock.isHeld("task-1")).toBe(false);
    });

    it("TTL 超過で holder() が null を返す", () => {
      lock.acquire("task-1", "worker-a", 10);
      vi.advanceTimersByTime(11);
      expect(lock.holder("task-1")).toBeNull();
    });

    it("TTL 内では isHeld() が true を返す", () => {
      lock.acquire("task-1", "worker-a", 10);
      vi.advanceTimersByTime(5);
      expect(lock.isHeld("task-1")).toBe(true);
    });
  });

  describe("異なる holder による二重取得の拒否テスト", () => {
    it("holder A が取得中に holder B が acquire() すると false", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.acquire("task-1", "worker-b", 5000)).toBe(false);
    });

    it("同一 holder が再度 acquire() すると true（再取得）", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.acquire("task-1", "worker-a", 5000)).toBe(true);
    });
  });

  describe("refresh テスト", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("refresh で TTL が延長され isHeld() が true を維持する", () => {
      lock.acquire("task-1", "worker-a", 10);
      vi.advanceTimersByTime(5);
      expect(lock.refresh("task-1", "worker-a", 10)).toBe(true);
      vi.advanceTimersByTime(8);
      // 元の TTL (10ms) なら expire しているが、refresh で延長されたため true
      expect(lock.isHeld("task-1")).toBe(true);
    });

    it("異なる holder での refresh は false", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.refresh("task-1", "worker-b", 5000)).toBe(false);
    });

    it("未保持での refresh は false", () => {
      expect(lock.refresh("task-1", "worker-a", 5000)).toBe(false);
    });
  });

  describe("release のエッジケース", () => {
    it("異なる holder での release は false", () => {
      lock.acquire("task-1", "worker-a", 5000);
      expect(lock.release("task-1", "worker-b")).toBe(false);
    });

    it("未保持での release は false", () => {
      expect(lock.release("task-1", "worker-a")).toBe(false);
    });
  });
});
