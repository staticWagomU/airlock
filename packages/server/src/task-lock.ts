import type { TaskLock } from "@symphony/shared";

interface LockEntry {
  holder: string;
  expiresAt: number;
}

/**
 * InMemoryTaskLock - TaskLock のインメモリ実装
 *
 * Map<taskId, { holder, expiresAt }> によるシンプルなロック管理。
 * 将来的に SQLite ベースの実装に差し替え可能。
 */
export class InMemoryTaskLock implements TaskLock {
  private readonly locks = new Map<string, LockEntry>();

  acquire(taskId: string, holder: string, ttlMs: number): boolean {
    const existing = this.locks.get(taskId);
    if (existing && existing.expiresAt > Date.now()) {
      // ロックが有効で別の holder が保持中
      if (existing.holder !== holder) {
        return false;
      }
      // 同じ holder なら再取得（TTL リセット）
    }
    // 未保持 or 期限切れ or 同一 holder → ロック取得
    this.locks.set(taskId, { holder, expiresAt: Date.now() + ttlMs });
    return true;
  }

  release(taskId: string, holder: string): boolean {
    const existing = this.locks.get(taskId);
    if (!existing) {
      return false;
    }
    if (existing.holder !== holder) {
      return false;
    }
    this.locks.delete(taskId);
    return true;
  }

  isHeld(taskId: string): boolean {
    const existing = this.locks.get(taskId);
    if (!existing) {
      return false;
    }
    if (existing.expiresAt <= Date.now()) {
      this.locks.delete(taskId);
      return false;
    }
    return true;
  }

  holder(taskId: string): string | null {
    const existing = this.locks.get(taskId);
    if (!existing) {
      return null;
    }
    if (existing.expiresAt <= Date.now()) {
      this.locks.delete(taskId);
      return null;
    }
    return existing.holder;
  }

  refresh(taskId: string, holder: string, ttlMs: number): boolean {
    const existing = this.locks.get(taskId);
    if (!existing) {
      return false;
    }
    if (existing.expiresAt <= Date.now()) {
      this.locks.delete(taskId);
      return false;
    }
    if (existing.holder !== holder) {
      return false;
    }
    existing.expiresAt = Date.now() + ttlMs;
    return true;
  }
}
