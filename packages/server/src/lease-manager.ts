import type { LeaseInfo } from "@symphony/shared";

const DEFAULT_LEASE_TTL_MS = 300_000; // 5 minutes

export class LeaseManager {
  private readonly leases = new Map<string, LeaseInfo>();
  private readonly taskIndex = new Map<string, string>(); // taskId → leaseToken

  issue(
    taskId: string,
    workerId: string,
    ttlMs: number = DEFAULT_LEASE_TTL_MS,
  ): LeaseInfo {
    // 既に同じ taskId にリースがある場合は先に revoke
    const existingToken = this.taskIndex.get(taskId);
    if (existingToken) {
      this.revoke(existingToken);
    }

    const leaseToken = crypto.randomUUID();
    const now = new Date();
    const lease: LeaseInfo = {
      leaseToken,
      taskId,
      workerId,
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + ttlMs).toISOString(),
      ttlMs,
    };
    this.leases.set(leaseToken, lease);
    this.taskIndex.set(taskId, leaseToken);
    return lease;
  }

  renew(leaseToken: string, ttlMs?: number): boolean {
    const lease = this.leases.get(leaseToken);
    if (!lease) return false;
    // 期限切れチェック
    if (new Date(lease.expiresAt).getTime() <= Date.now()) return false;
    const newTtl = ttlMs ?? lease.ttlMs;
    lease.expiresAt = new Date(Date.now() + newTtl).toISOString();
    lease.ttlMs = newTtl;
    return true;
  }

  revoke(leaseToken: string): boolean {
    const lease = this.leases.get(leaseToken);
    if (!lease) return false;
    this.leases.delete(leaseToken);
    this.taskIndex.delete(lease.taskId);
    return true;
  }

  validate(leaseToken: string, taskId: string): boolean {
    const lease = this.leases.get(leaseToken);
    if (!lease) return false;
    if (lease.taskId !== taskId) return false;
    // 期限切れならば無効
    if (new Date(lease.expiresAt).getTime() <= Date.now()) return false;
    return true;
  }

  getByTask(taskId: string): LeaseInfo | null {
    const token = this.taskIndex.get(taskId);
    if (!token) return null;
    const lease = this.leases.get(token);
    if (!lease) return null;
    // 期限切れチェック（遅延クリーンアップはしない、collectExpired の責務）
    return lease;
  }

  getByWorker(workerId: string): LeaseInfo[] {
    return Array.from(this.leases.values()).filter(
      (lease) => lease.workerId === workerId,
    );
  }

  collectExpired(): LeaseInfo[] {
    const now = Date.now();
    const expired: LeaseInfo[] = [];
    for (const [token, lease] of this.leases) {
      if (new Date(lease.expiresAt).getTime() <= now) {
        expired.push(lease);
        this.leases.delete(token);
        this.taskIndex.delete(lease.taskId);
      }
    }
    return expired;
  }
}
