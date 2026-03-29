import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeaseManager } from "../lease-manager.js";

describe("LeaseManager", () => {
  let manager: LeaseManager;

  beforeEach(() => {
    manager = new LeaseManager();
  });

  describe("issue", () => {
    it("リースを発行すると LeaseInfo が返る", () => {
      const lease = manager.issue("task-1", "worker-a");
      expect(lease).toBeDefined();
      expect(lease.taskId).toBe("task-1");
      expect(lease.workerId).toBe("worker-a");
      expect(lease.leaseToken).toBeDefined();
      expect(lease.issuedAt).toBeDefined();
      expect(lease.expiresAt).toBeDefined();
      expect(lease.ttlMs).toBe(300_000);
    });

    it("leaseToken が UUID 形式", () => {
      const lease = manager.issue("task-1", "worker-a");
      const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      expect(lease.leaseToken).toMatch(uuidRegex);
    });

    it("issuedAt, expiresAt が適切に設定される", () => {
      vi.useFakeTimers();
      try {
        const now = new Date("2026-01-01T00:00:00.000Z");
        vi.setSystemTime(now);

        const lease = manager.issue("task-1", "worker-a", 60_000);
        expect(lease.issuedAt).toBe("2026-01-01T00:00:00.000Z");
        expect(lease.expiresAt).toBe("2026-01-01T00:01:00.000Z");
      } finally {
        vi.useRealTimers();
      }
    });

    it("同じ taskId に二重発行すると古いリースが revoke される", () => {
      const lease1 = manager.issue("task-1", "worker-a");
      const lease2 = manager.issue("task-1", "worker-b");

      // 新しいリースが有効
      expect(lease2.taskId).toBe("task-1");
      expect(lease2.workerId).toBe("worker-b");
      expect(lease2.leaseToken).not.toBe(lease1.leaseToken);

      // 古いトークンで validate すると false
      expect(manager.validate(lease1.leaseToken, "task-1")).toBe(false);
      // 新しいトークンで validate すると true
      expect(manager.validate(lease2.leaseToken, "task-1")).toBe(true);

      // getByTask は新しいリースを返す
      const current = manager.getByTask("task-1");
      expect(current?.leaseToken).toBe(lease2.leaseToken);
    });

    it("getByTask で発行したリースが取得できる", () => {
      const lease = manager.issue("task-1", "worker-a");
      const retrieved = manager.getByTask("task-1");
      expect(retrieved).not.toBeNull();
      expect(retrieved?.leaseToken).toBe(lease.leaseToken);
      expect(retrieved?.taskId).toBe(lease.taskId);
      expect(retrieved?.workerId).toBe(lease.workerId);
    });
  });

  describe("renew", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("有効なリースの renew は true を返し expiresAt が更新される", () => {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      const lease = manager.issue("task-1", "worker-a", 60_000);
      const originalExpiresAt = lease.expiresAt;

      // 30秒経過
      vi.advanceTimersByTime(30_000);

      const result = manager.renew(lease.leaseToken);
      expect(result).toBe(true);

      // renew 後の expiresAt は更新されている
      const updated = manager.getByTask("task-1");
      expect(updated).not.toBeNull();
      expect(updated?.expiresAt).not.toBe(originalExpiresAt);
      // 30秒時点 + デフォルト60秒 = 90秒後
      expect(updated?.expiresAt).toBe("2026-01-01T00:01:30.000Z");
    });

    it("存在しないトークンの renew は false を返す", () => {
      expect(manager.renew("non-existent-token")).toBe(false);
    });

    it("期限切れリースの renew は false を返す", () => {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      const lease = manager.issue("task-1", "worker-a", 1_000);

      // 2秒経過（TTL 1秒を超過）
      vi.advanceTimersByTime(2_000);

      expect(manager.renew(lease.leaseToken)).toBe(false);
    });

    it("カスタム ttlMs での renew", () => {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      const lease = manager.issue("task-1", "worker-a", 60_000);

      vi.advanceTimersByTime(10_000);

      const result = manager.renew(lease.leaseToken, 120_000);
      expect(result).toBe(true);

      const updated = manager.getByTask("task-1");
      // 10秒時点 + 120秒 = 130秒後
      expect(updated?.expiresAt).toBe("2026-01-01T00:02:10.000Z");
      expect(updated?.ttlMs).toBe(120_000);
    });
  });

  describe("revoke", () => {
    it("有効なリースの revoke は true を返す", () => {
      const lease = manager.issue("task-1", "worker-a");
      expect(manager.revoke(lease.leaseToken)).toBe(true);
    });

    it("revoke 後 getByTask は null を返す", () => {
      const lease = manager.issue("task-1", "worker-a");
      manager.revoke(lease.leaseToken);
      expect(manager.getByTask("task-1")).toBeNull();
    });

    it("存在しないトークンの revoke は false を返す", () => {
      expect(manager.revoke("non-existent-token")).toBe(false);
    });
  });

  describe("validate", () => {
    it("有効なリース + 正しい taskId で true を返す", () => {
      const lease = manager.issue("task-1", "worker-a");
      expect(manager.validate(lease.leaseToken, "task-1")).toBe(true);
    });

    it("有効なリース + 間違った taskId で false を返す", () => {
      const lease = manager.issue("task-1", "worker-a");
      expect(manager.validate(lease.leaseToken, "task-2")).toBe(false);
    });

    it("存在しないトークンで false を返す", () => {
      expect(manager.validate("non-existent-token", "task-1")).toBe(false);
    });

    it("期限切れリースで false を返す", () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
        const lease = manager.issue("task-1", "worker-a", 1_000);

        vi.advanceTimersByTime(2_000);

        expect(manager.validate(lease.leaseToken, "task-1")).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("getByWorker", () => {
    it("指定 workerId のリース一覧を返す", () => {
      manager.issue("task-1", "worker-a");
      manager.issue("task-2", "worker-a");
      manager.issue("task-3", "worker-b");

      const leases = manager.getByWorker("worker-a");
      expect(leases).toHaveLength(2);
      expect(leases.every((l) => l.workerId === "worker-a")).toBe(true);
      const taskIds = leases.map((l) => l.taskId).sort();
      expect(taskIds).toEqual(["task-1", "task-2"]);
    });

    it("別 workerId のリースは含まない", () => {
      manager.issue("task-1", "worker-a");
      manager.issue("task-2", "worker-b");

      const leases = manager.getByWorker("worker-a");
      expect(leases).toHaveLength(1);
      expect(leases[0].taskId).toBe("task-1");
      expect(leases[0].workerId).toBe("worker-a");

      // worker-b のリースが含まれていないことを確認
      expect(leases.some((l) => l.workerId === "worker-b")).toBe(false);
    });
  });

  describe("collectExpired", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("期限切れリースを返す", () => {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      manager.issue("task-1", "worker-a", 1_000);
      manager.issue("task-2", "worker-b", 2_000);

      vi.advanceTimersByTime(1_500);

      const expired = manager.collectExpired();
      expect(expired).toHaveLength(1);
      expect(expired[0].taskId).toBe("task-1");
    });

    it("期限切れリースが削除される（collectExpired 後に getByTask は null）", () => {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      manager.issue("task-1", "worker-a", 1_000);

      vi.advanceTimersByTime(2_000);

      manager.collectExpired();
      expect(manager.getByTask("task-1")).toBeNull();
    });

    it("有効なリースは削除されない", () => {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      manager.issue("task-1", "worker-a", 1_000);
      manager.issue("task-2", "worker-b", 60_000);

      vi.advanceTimersByTime(2_000);

      const expired = manager.collectExpired();
      expect(expired).toHaveLength(1);
      expect(expired[0].taskId).toBe("task-1");

      // task-2 はまだ有効
      const remaining = manager.getByTask("task-2");
      expect(remaining).not.toBeNull();
      expect(remaining?.taskId).toBe("task-2");
    });
  });
});
