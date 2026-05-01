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
    environment: sanitizeExecutorEnvironment(
      request.executorKind,
      request.environment ?? {},
    ),
    limits: request.limits,
    runId: request.runId,
    workspacePolicy: request.workspacePolicy,
  };
}

export function sanitizeExecutorEnvironment(
  executorKind: ExecutorKind,
  environment: Record<string, string>,
): Record<string, string> {
  if (!isRemoteExecutorKind(executorKind)) return { ...environment };

  return Object.fromEntries(
    Object.entries(environment).filter(
      ([key]) => !isConnectorSecretEnvKey(key),
    ),
  );
}

function isRemoteExecutorKind(executorKind: ExecutorKind): boolean {
  return ["ssh-pc", "exe-dev", "sprites"].includes(executorKind);
}

function isConnectorSecretEnvKey(key: string): boolean {
  const normalized = key.toUpperCase();
  if (normalized === "RAW_COMMUNICATION_HISTORY") return true;
  const connectorHints = [
    "CONNECTOR",
    "GMAIL",
    "GOOGLE_CALENDAR",
    "CALENDAR",
    "LINE_WORKS",
    "SLACK",
  ];
  const secretHints = [
    "ACCESS_TOKEN",
    "AUTH_TOKEN",
    "CREDENTIAL",
    "OAUTH",
    "REFRESH_TOKEN",
    "SECRET",
    "TOKEN",
  ];
  return (
    connectorHints.some((hint) => normalized.includes(hint)) &&
    secretHints.some((hint) => normalized.includes(hint))
  );
}
