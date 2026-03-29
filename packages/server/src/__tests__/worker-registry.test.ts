import type { WorkerRegistration } from "@symphony/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkerRegistry } from "../worker-registry.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeRegistration(
  overrides?: Partial<WorkerRegistration>,
): WorkerRegistration {
  return {
    hostname: "desktop-01",
    capabilities: ["claude-code"],
    maxConcurrent: 2,
    ...overrides,
  };
}

describe("WorkerRegistry", () => {
  let registry: WorkerRegistry;

  beforeEach(() => {
    registry = new WorkerRegistry();
  });

  describe("register", () => {
    it("ワーカーを登録すると WorkerInfo が返る", () => {
      const reg = makeRegistration();
      const worker = registry.register(reg);

      expect(worker).toBeDefined();
      expect(worker.hostname).toBe("desktop-01");
      expect(worker.capabilities).toEqual(["claude-code"]);
      expect(worker.maxConcurrent).toBe(2);
    });

    it("workerId が UUID 形式", () => {
      const worker = registry.register(makeRegistration());
      expect(worker.workerId).toMatch(UUID_REGEX);
    });

    it("status が 'active'", () => {
      const worker = registry.register(makeRegistration());
      expect(worker.status).toBe("active");
    });

    it("registeredAt と lastHeartbeatAt が設定される", () => {
      const worker = registry.register(makeRegistration());
      expect(worker.registeredAt).toBeTruthy();
      expect(worker.lastHeartbeatAt).toBeTruthy();
      // ISO 8601 形式であること
      expect(new Date(worker.registeredAt).toISOString()).toBe(
        worker.registeredAt,
      );
      expect(new Date(worker.lastHeartbeatAt).toISOString()).toBe(
        worker.lastHeartbeatAt,
      );
      // 登録時は同じ値
      expect(worker.registeredAt).toBe(worker.lastHeartbeatAt);
    });

    it("複数ワーカーの登録で異なる workerId", () => {
      const w1 = registry.register(makeRegistration());
      const w2 = registry.register(
        makeRegistration({ hostname: "desktop-02" }),
      );
      expect(w1.workerId).not.toBe(w2.workerId);
    });
  });

  describe("deregister", () => {
    it("登録済みワーカーを deregister すると getWorker が null を返す", () => {
      const worker = registry.register(makeRegistration());
      registry.deregister(worker.workerId);
      expect(registry.getWorker(worker.workerId)).toBeNull();
    });

    it("未登録の workerId で deregister してもエラーにならない", () => {
      expect(() => registry.deregister("non-existent-id")).not.toThrow();
    });
  });

  describe("heartbeat", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("登録済みワーカーの heartbeat は true を返し lastHeartbeatAt を更新する", () => {
      const worker = registry.register(makeRegistration());
      const originalHb = worker.lastHeartbeatAt;

      vi.advanceTimersByTime(5000);

      const result = registry.heartbeat(worker.workerId);
      expect(result).toBe(true);

      const updated = registry.getWorker(worker.workerId);
      expect(updated).not.toBeNull();
      expect(updated?.lastHeartbeatAt).not.toBe(originalHb);
    });

    it("未登録 workerId の heartbeat は false を返す", () => {
      const result = registry.heartbeat("non-existent-id");
      expect(result).toBe(false);
    });

    it("disconnected ワーカーの heartbeat で status が 'active' に復帰する", () => {
      const worker = registry.register(makeRegistration());

      // タイムアウトを超過させて disconnected にする
      vi.advanceTimersByTime(60_000);
      registry.detectDisconnected(30_000);

      const disconnected = registry.getWorker(worker.workerId);
      expect(disconnected?.status).toBe("disconnected");

      // heartbeat で復帰
      const result = registry.heartbeat(worker.workerId);
      expect(result).toBe(true);

      const recovered = registry.getWorker(worker.workerId);
      expect(recovered?.status).toBe("active");
    });
  });

  describe("getActiveWorkers", () => {
    it("active ワーカーのみ返す", () => {
      const w1 = registry.register(makeRegistration({ hostname: "host-1" }));
      registry.register(makeRegistration({ hostname: "host-2" }));

      const actives = registry.getActiveWorkers();
      expect(actives).toHaveLength(2);
      expect(actives.every((w) => w.status === "active")).toBe(true);

      // w1 のみ含まれることを名前で確認
      expect(actives.map((w) => w.hostname)).toContain(w1.hostname);
    });

    it("draining ワーカーは含まない", () => {
      const w1 = registry.register(makeRegistration({ hostname: "host-1" }));
      registry.register(makeRegistration({ hostname: "host-2" }));

      // 直接 status を変更して draining にする
      const stored = registry.getWorker(w1.workerId);
      if (stored) stored.status = "draining";

      const actives = registry.getActiveWorkers();
      expect(actives).toHaveLength(1);
      expect(actives[0].hostname).toBe("host-2");
    });

    it("disconnected ワーカーは含まない", () => {
      vi.useFakeTimers();

      const w1 = registry.register(makeRegistration({ hostname: "host-1" }));
      registry.register(makeRegistration({ hostname: "host-2" }));

      // w1 を disconnected にする
      vi.advanceTimersByTime(60_000);
      // w2 だけ heartbeat して active に保つ
      const allWorkers = registry.getActiveWorkers();
      const w2 = allWorkers.find((w) => w.hostname === "host-2");
      if (w2) registry.heartbeat(w2.workerId);

      registry.detectDisconnected(30_000);

      const disconnectedW1 = registry.getWorker(w1.workerId);
      expect(disconnectedW1?.status).toBe("disconnected");

      const actives = registry.getActiveWorkers();
      expect(actives).toHaveLength(1);
      expect(actives[0].hostname).toBe("host-2");

      vi.useRealTimers();
    });
  });

  describe("getWorkersForHost", () => {
    it("指定 hostname のワーカーのみ返す", () => {
      registry.register(makeRegistration({ hostname: "host-a" }));
      registry.register(makeRegistration({ hostname: "host-a" }));
      registry.register(makeRegistration({ hostname: "host-b" }));

      const result = registry.getWorkersForHost("host-a");
      expect(result).toHaveLength(2);
      expect(result.every((w) => w.hostname === "host-a")).toBe(true);
    });

    it("disconnected は除外する", () => {
      vi.useFakeTimers();

      const w1 = registry.register(makeRegistration({ hostname: "host-a" }));
      registry.register(makeRegistration({ hostname: "host-a" }));

      // w1 を disconnected にする
      vi.advanceTimersByTime(60_000);
      // w2 だけ heartbeat
      const allForHost = registry.getWorkersForHost("host-a");
      const w2 = allForHost.find((w) => w.workerId !== w1.workerId);
      if (w2) registry.heartbeat(w2.workerId);

      registry.detectDisconnected(30_000);

      const result = registry.getWorkersForHost("host-a");
      expect(result).toHaveLength(1);
      expect(result[0].workerId).not.toBe(w1.workerId);

      vi.useRealTimers();
    });

    it("draining は含む", () => {
      const w1 = registry.register(makeRegistration({ hostname: "host-a" }));

      // draining に変更
      const stored = registry.getWorker(w1.workerId);
      if (stored) stored.status = "draining";

      const result = registry.getWorkersForHost("host-a");
      expect(result).toHaveLength(1);
      expect(result[0].status).toBe("draining");
    });
  });

  describe("detectDisconnected", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("heartbeat タイムアウト超過のワーカーを disconnected に変更して返す", () => {
      const worker = registry.register(makeRegistration());
      expect(worker.status).toBe("active");

      vi.advanceTimersByTime(60_000);

      const disconnected = registry.detectDisconnected(30_000);
      expect(disconnected).toHaveLength(1);
      expect(disconnected[0].workerId).toBe(worker.workerId);
      expect(disconnected[0].status).toBe("disconnected");

      // getWorker でも disconnected になっている
      const stored = registry.getWorker(worker.workerId);
      expect(stored?.status).toBe("disconnected");
    });

    it("タイムアウト内のワーカーは変更しない", () => {
      registry.register(makeRegistration());

      vi.advanceTimersByTime(10_000);

      const disconnected = registry.detectDisconnected(30_000);
      expect(disconnected).toHaveLength(0);
    });

    it("既に disconnected のワーカーは結果に含まない", () => {
      const worker = registry.register(makeRegistration());

      // 1回目の検出
      vi.advanceTimersByTime(60_000);
      const first = registry.detectDisconnected(30_000);
      expect(first).toHaveLength(1);
      expect(first[0].workerId).toBe(worker.workerId);

      // 時間を更に進めて2回目
      vi.advanceTimersByTime(60_000);
      const second = registry.detectDisconnected(30_000);
      expect(second).toHaveLength(0);
    });
  });
});
