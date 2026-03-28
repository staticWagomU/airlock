import type { SubAgentTask } from "@symphony/shared";

export interface SubAgentManagerConfig {
  maxConcurrent: number;
  maxIterationsPerAgent: number;
}

export type AgentExecutor = (prompt: string) => Promise<string>;

const DEFAULT_CONFIG: SubAgentManagerConfig = {
  maxConcurrent: 3,
  maxIterationsPerAgent: 5,
};

export class SubAgentManager {
  private tasks: Map<string, SubAgentTask> = new Map();
  private seq = 0;
  private config: SubAgentManagerConfig;
  private executor: AgentExecutor;
  private disposed = false;

  constructor(
    executor: AgentExecutor,
    config?: Partial<SubAgentManagerConfig>,
  ) {
    this.executor = executor;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * サブエージェントを起動し、即座にタスクIDを返す。
   * 実行は非同期で行われる (Promise ベース)。
   * 同時実行数が maxConcurrent を超えた場合はエラーを throw する。
   */
  async spawn(parentTaskId: string, prompt: string): Promise<string> {
    if (this.disposed) {
      throw new Error("SubAgentManager has been disposed");
    }

    if (this.runningCount() >= this.config.maxConcurrent) {
      throw new Error(
        `Max concurrent sub-agents (${this.config.maxConcurrent}) reached`,
      );
    }

    const id = `sa-${++this.seq}`;
    const task: SubAgentTask = {
      id,
      parentTaskId,
      prompt,
      status: "running",
      startedAt: new Date().toISOString(),
    };
    this.tasks.set(id, task);

    // Fire-and-forget: run executor in background
    this.executor(prompt).then(
      (result) => {
        const current = this.tasks.get(id);
        if (current && current.status === "running") {
          this.tasks.set(id, {
            ...current,
            status: "completed",
            result,
            completedAt: new Date().toISOString(),
          });
        }
      },
      (error: unknown) => {
        const current = this.tasks.get(id);
        if (current && current.status === "running") {
          const message =
            error instanceof Error ? error.message : String(error);
          this.tasks.set(id, {
            ...current,
            status: "failed",
            error: message,
            completedAt: new Date().toISOString(),
          });
        }
      },
    );

    return id;
  }

  /**
   * サブエージェントの結果を取得する。
   * 実行中なら status: "running" のまま返す。
   */
  getResult(taskId: string): SubAgentTask | undefined {
    return this.tasks.get(taskId);
  }

  /**
   * 全サブエージェントの一覧を返す。
   * parentTaskId 指定時はそのタスクのサブエージェントのみ。
   */
  list(parentTaskId?: string): SubAgentTask[] {
    const all = [...this.tasks.values()];
    if (parentTaskId === undefined) {
      return all;
    }
    return all.filter((t) => t.parentTaskId === parentTaskId);
  }

  /**
   * 実行中のサブエージェント数を返す。
   */
  runningCount(): number {
    let count = 0;
    for (const task of this.tasks.values()) {
      if (task.status === "running") {
        count++;
      }
    }
    return count;
  }

  /**
   * 親タスク完了時に関連サブエージェントをクリーンアップ。
   * 実行中のものはキャンセルされる（executor は Promise なので resolve を待たずに結果を捨てる）。
   */
  cleanup(parentTaskId: string): void {
    for (const [id, task] of this.tasks) {
      if (task.parentTaskId === parentTaskId) {
        this.tasks.delete(id);
      }
    }
  }

  /**
   * 全サブエージェントをクリーンアップ（shutdown時）。
   */
  dispose(): void {
    this.disposed = true;
    this.tasks.clear();
  }
}
