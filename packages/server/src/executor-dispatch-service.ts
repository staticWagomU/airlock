import type {
  ExecutorKind,
  ExecutorLimits,
  ExecutorRunHandle,
  TaskPacket,
  WorkspacePolicy,
} from "@airlock/shared";
import type { ExecutorRegistry } from "./executor-registry.js";
import {
  type BuildExecutorStartRequestOptions,
  buildExecutorStartRequestFromTaskPacket,
} from "./executor-start-request-mapper.js";

export type ExecutorDispatchRequest = {
  packet: TaskPacket;
  executorKind: ExecutorKind;
  runId: string;
  workspacePolicy: WorkspacePolicy;
  limits: ExecutorLimits;
  environment?: Record<string, string>;
};

export type ExecutorDispatchResult =
  | { ok: true; handle: ExecutorRunHandle }
  | { ok: false; reason: string };

export type ExecutorDispatchServiceOptions = {
  registry: Pick<ExecutorRegistry, "resolve">;
};

export class ExecutorDispatchService {
  private readonly registry: Pick<ExecutorRegistry, "resolve">;

  constructor(options: ExecutorDispatchServiceOptions) {
    this.registry = options.registry;
  }

  async dispatch(
    request: ExecutorDispatchRequest,
  ): Promise<ExecutorDispatchResult> {
    const resolved = this.registry.resolve({
      boundary: request.packet.boundary,
      kind: request.executorKind,
    });
    if (!resolved.ok) {
      return { ok: false, reason: resolved.reason };
    }

    const startRequest = buildExecutorStartRequestFromTaskPacket(
      request.packet,
      toStartRequestOptions(request),
    );
    return {
      handle: await resolved.executor.start(startRequest),
      ok: true,
    };
  }
}

function toStartRequestOptions(
  request: ExecutorDispatchRequest,
): BuildExecutorStartRequestOptions {
  return {
    environment: request.environment,
    limits: request.limits,
    runId: request.runId,
    workspacePolicy: request.workspacePolicy,
  };
}
