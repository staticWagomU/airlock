/**
 * TaskLock - タスクレベルの排他ロックインターフェース
 *
 * holder = workerId or "orchestrator"
 * TTL 付きで、保持者がクラッシュしても自動解放される
 */
export interface TaskLock {
  /** ロックを取得する。成功なら true、既に他者が保持中なら false */
  acquire(taskId: string, holder: string, ttlMs: number): boolean;

  /** ロックを解放する。holder が一致しなければ false */
  release(taskId: string, holder: string): boolean;

  /** taskId のロックが現在保持されているか */
  isHeld(taskId: string): boolean;

  /** 現在の holder を返す。ロックがなければ null */
  holder(taskId: string): string | null;

  /** TTL を延長する。holder が一致しなければ false */
  refresh(taskId: string, holder: string, ttlMs: number): boolean;
}
