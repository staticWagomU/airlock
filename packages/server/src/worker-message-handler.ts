import type {
  ExecutionArtifacts,
  LeaseRevoked,
  OrchestratorMessage,
  RunAttemptPhase,
  WorkerConfig,
  WorkerHeartbeat,
  WorkerMessage,
  WorkerTaskComplete,
  WorkerTaskFailed,
  WorkerTaskProgress,
} from "@symphony/shared";
import type { LeaseManager } from "./lease-manager.js";
import type { WorkerRegistry } from "./worker-registry.js";

export interface WorkerMessageHandlerCallbacks {
  /** worker-task-complete 受信時に呼ばれる */
  onTaskComplete?: (
    taskId: string,
    result: "succeeded" | "failed",
    message?: string,
    artifacts?: ExecutionArtifacts,
  ) => void;
  /** worker-task-failed 受信時に呼ばれる */
  onTaskFailed?: (
    taskId: string,
    error: string,
    phase: RunAttemptPhase,
  ) => void;
  /** worker-task-progress 受信時に呼ばれる（UI broadcast 用） */
  onTaskProgress?: (taskId: string, message: string) => void;
}

export class WorkerMessageHandler {
  readonly workerConfig: WorkerConfig;

  constructor(
    private readonly registry: WorkerRegistry,
    private readonly leaseManager: LeaseManager,
    workerConfig: WorkerConfig,
    private readonly callbacks: WorkerMessageHandlerCallbacks = {},
  ) {
    this.workerConfig = workerConfig;
  }

  /**
   * ワーカーからのメッセージを処理し、レスポンスを返す。
   * レスポンス不要の場合は null を返す。
   * worker-register は WsServer 側で処理するため、ここでは扱わない。
   */
  handle(workerId: string, message: WorkerMessage): OrchestratorMessage | null {
    switch (message.type) {
      case "worker-register":
        // register は WsServer 側で接続管理と紐づけて行うため、ここでは処理しない
        return null;
      case "worker-heartbeat":
        return this.handleHeartbeat(workerId, message);
      case "worker-task-complete":
        return this.handleTaskComplete(workerId, message);
      case "worker-task-failed":
        return this.handleTaskFailed(workerId, message);
      case "worker-task-progress":
        return this.handleTaskProgress(workerId, message);
    }
  }

  private handleHeartbeat(workerId: string, message: WorkerHeartbeat): null {
    this.registry.heartbeat(workerId);
    for (const token of message.leaseTokens) {
      this.leaseManager.renew(token);
    }
    return null;
  }

  private handleTaskComplete(
    _workerId: string,
    message: WorkerTaskComplete,
  ): LeaseRevoked | null {
    if (!this.leaseManager.validate(message.leaseToken, message.taskId)) {
      return this.createLeaseRevoked(message.leaseToken, message.taskId);
    }
    this.leaseManager.revoke(message.leaseToken);
    this.callbacks.onTaskComplete?.(
      message.taskId,
      message.result,
      message.message,
      message.artifacts,
    );
    return null;
  }

  private handleTaskFailed(
    _workerId: string,
    message: WorkerTaskFailed,
  ): LeaseRevoked | null {
    if (!this.leaseManager.validate(message.leaseToken, message.taskId)) {
      return this.createLeaseRevoked(message.leaseToken, message.taskId);
    }
    this.leaseManager.revoke(message.leaseToken);
    this.callbacks.onTaskFailed?.(message.taskId, message.error, message.phase);
    return null;
  }

  private handleTaskProgress(
    _workerId: string,
    message: WorkerTaskProgress,
  ): LeaseRevoked | null {
    if (!this.leaseManager.validate(message.leaseToken, message.taskId)) {
      return this.createLeaseRevoked(message.leaseToken, message.taskId);
    }
    this.callbacks.onTaskProgress?.(message.taskId, message.message);
    return null;
  }

  private createLeaseRevoked(leaseToken: string, taskId: string): LeaseRevoked {
    return {
      type: "lease-revoked",
      leaseToken,
      taskId,
      reason: "Lease is invalid or expired",
    };
  }
}
