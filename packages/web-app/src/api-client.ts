import type {
  AmbientControlPlaneSnapshot,
  AmbientCreateShortTermMemoryRequest,
  AmbientDispatchRequest,
  AmbientIngestRequest,
  AmbientTask,
  AmbientTaskReviewRequest,
  AuditLogEntry,
  Boundary,
  ConnectorConfiguration,
  ExecutorResult,
  LongTermMemoryEntry,
  LongTermMemoryKind,
  MemoryEntry,
  PromotionCandidate,
  Run,
  RuntimeSnapshot,
  ShortTermMemoryEntry,
  SubAgentTask,
  TaskMarkdown,
  TaskPacket,
} from "@airlock/shared";

export interface AmbientLink {
  kind: "source" | "related" | "run" | "workspace" | "pr" | "obsidian";
  label: string;
  url: string;
}

/** サーバーの base URL を取得する。Electron では window.__AIRLOCK_CONFIG__ 経由で注入される。 */
function getBaseUrl(): string {
  const browserConfig = globalThis as typeof globalThis & {
    __AIRLOCK_CONFIG__?: { serverUrl?: string };
  };

  if (
    typeof window !== "undefined" &&
    browserConfig.__AIRLOCK_CONFIG__ != null
  ) {
    const cfg = browserConfig.__AIRLOCK_CONFIG__;
    if (cfg.serverUrl) {
      return `${cfg.serverUrl}/api/v1`;
    }
  }
  return "/api/v1";
}

const BASE_URL = getBaseUrl();

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API error ${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

export const apiClient = {
  fetchAmbientControlPlane: (
    boundary?: Boundary,
  ): Promise<AmbientControlPlaneSnapshot> =>
    request<AmbientControlPlaneSnapshot>(
      `/ambient/control-plane${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ),

  fetchReadOnlyConnectors: (
    boundary?: Boundary,
  ): Promise<
    Array<{
      kind: "email" | "slack" | "calendar" | "line_works";
      accessProfile: "read-only" | "draft-only";
      accountIds?: string[];
    }>
  > =>
    request<{
      connectors: Array<{
        kind: "email" | "slack" | "calendar" | "line_works";
        accessProfile: "read-only" | "draft-only";
        accountIds?: string[];
      }>;
    }>(
      `/connectors/read-only${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ).then((r) => r.connectors),

  ingestReadOnlyConnector: (
    kind: "email" | "slack" | "calendar" | "line_works",
    requestBody?: {
      boundary?: Boundary;
      accountId?: string;
      workspaceId?: string;
      limit?: number;
    },
  ): Promise<string[]> =>
    request<{ ok: true; ingested: string[] }>(
      `/connectors/read-only/${encodeURIComponent(kind)}/ingest`,
      {
        method: "POST",
        body: JSON.stringify(requestBody ?? {}),
      },
    ).then((r) => r.ingested),

  fetchConnectorConfigurations: (
    boundary?: Boundary,
  ): Promise<ConnectorConfiguration[]> =>
    request<{ configurations: ConnectorConfiguration[] }>(
      `/connectors/configurations${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ).then((r) => r.configurations),

  upsertConnectorConfiguration: (
    configuration: ConnectorConfiguration,
  ): Promise<ConnectorConfiguration> =>
    request<{ configuration: ConnectorConfiguration }>(
      "/connectors/configurations",
      {
        method: "POST",
        body: JSON.stringify(configuration),
      },
    ).then((r) => r.configuration),

  fetchState: (): Promise<RuntimeSnapshot> => request("/state"),

  fetchTasks: (): Promise<TaskMarkdown[]> =>
    request<{ tasks: TaskMarkdown[] }>("/tasks").then((r) => r.tasks),

  fetchAmbientTasks: (boundary?: Boundary): Promise<AmbientTask[]> =>
    request<{ tasks: AmbientTask[] }>(
      `/ambient/tasks${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ).then((r) => r.tasks),

  fetchAmbientRuns: (boundary?: Boundary, taskId?: string): Promise<Run[]> => {
    const params = new URLSearchParams();
    if (boundary) params.set("boundary", boundary);
    if (taskId) params.set("taskId", taskId);
    const query = params.toString();
    return request<{ runs: Run[] }>(
      `/ambient/runs${query ? `?${query}` : ""}`,
    ).then((r) => r.runs);
  },

  stopAmbientRun: (
    runId: string,
    requestBody?: { boundary?: Boundary; reason?: string },
  ): Promise<Run> =>
    request<{ ok: true; run: Run }>(
      `/ambient/runs/${encodeURIComponent(runId)}/stop${
        requestBody?.boundary
          ? `?boundary=${encodeURIComponent(requestBody.boundary)}`
          : ""
      }`,
      {
        method: "POST",
        body: JSON.stringify({ reason: requestBody?.reason }),
      },
    ).then((r) => r.run),

  resumeAmbientRun: (
    runId: string,
    requestBody: { boundary?: Boundary; prompt: string },
  ): Promise<Run> =>
    request<{ ok: true; run: Run }>(
      `/ambient/runs/${encodeURIComponent(runId)}/resume${
        requestBody.boundary
          ? `?boundary=${encodeURIComponent(requestBody.boundary)}`
          : ""
      }`,
      {
        method: "POST",
        body: JSON.stringify({ prompt: requestBody.prompt }),
      },
    ).then((r) => r.run),

  changeAmbientRunExecutor: (
    runId: string,
    requestBody: { boundary?: Boundary; executorKind: string },
  ): Promise<Run> =>
    request<{ ok: true; run: Run }>(
      `/ambient/runs/${encodeURIComponent(runId)}/executor${
        requestBody.boundary
          ? `?boundary=${encodeURIComponent(requestBody.boundary)}`
          : ""
      }`,
      {
        method: "POST",
        body: JSON.stringify({ executorKind: requestBody.executorKind }),
      },
    ).then((r) => r.run),

  acknowledgeRunBlocker: (
    runId: string,
    requestBody?: { boundary?: Boundary; reason?: string },
  ): Promise<Run> =>
    request<{ ok: true; run: Run }>(
      `/ambient/runs/${encodeURIComponent(runId)}/blockers/ack${
        requestBody?.boundary
          ? `?boundary=${encodeURIComponent(requestBody.boundary)}`
          : ""
      }`,
      {
        method: "POST",
        body: JSON.stringify({ reason: requestBody?.reason }),
      },
    ).then((r) => r.run),

  fetchAmbientTaskLinks: (id: string): Promise<AmbientLink[]> =>
    request<{ links: AmbientLink[] }>(
      `/ambient/tasks/${encodeURIComponent(id)}/links`,
    ).then((r) => r.links),

  ingestAmbientTasks: (
    requestBody: AmbientIngestRequest,
  ): Promise<AmbientTask[]> =>
    request<{ ok: true; tasks: AmbientTask[] }>("/ambient/tasks/ingest", {
      method: "POST",
      body: JSON.stringify(requestBody),
    }).then((r) => r.tasks),

  approveAmbientTask: (
    id: string,
    requestBody?: AmbientTaskReviewRequest,
  ): Promise<AmbientTask> =>
    request<{ ok: true; task: AmbientTask }>(
      `/ambient/tasks/${encodeURIComponent(id)}/approve`,
      {
        method: "POST",
        body: JSON.stringify(requestBody ?? {}),
      },
    ).then((r) => r.task),

  rejectAmbientTask: (id: string): Promise<AmbientTask> =>
    request<{ ok: true; task: AmbientTask }>(
      `/ambient/tasks/${encodeURIComponent(id)}/reject`,
      {
        method: "POST",
      },
    ).then((r) => r.task),

  holdAmbientTask: (id: string): Promise<AmbientTask> =>
    request<{ ok: true; task: AmbientTask }>(
      `/ambient/tasks/${encodeURIComponent(id)}/hold`,
      {
        method: "POST",
      },
    ).then((r) => r.task),

  dispatchAmbientTask: (
    id: string,
    requestBody: AmbientDispatchRequest,
  ): Promise<{ task: AmbientTask; packet: TaskPacket; taskId: string }> =>
    request<{
      ok: true;
      task: AmbientTask;
      packet: TaskPacket;
      taskId: string;
    }>(`/ambient/tasks/${encodeURIComponent(id)}/dispatch`, {
      method: "POST",
      body: JSON.stringify(requestBody),
    }).then((r) => ({
      task: r.task,
      packet: r.packet,
      taskId: r.taskId,
    })),

  fetchExecutorPackets: (boundary?: Boundary): Promise<TaskPacket[]> =>
    request<{ packets: TaskPacket[] }>(
      `/executor/packets${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ).then((r) => r.packets),

  enqueueTaskPacket: (
    packet: TaskPacket,
  ): Promise<{ ok: true; packetId: string; taskId: string }> =>
    request("/executor/packets", {
      method: "POST",
      body: JSON.stringify(packet),
    }),

  fetchExecutorResults: (boundary?: Boundary): Promise<ExecutorResult[]> =>
    request<{ results: ExecutorResult[] }>(
      `/executor/results${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ).then((r) => r.results),

  approveTask: (id: string): Promise<void> =>
    request(`/tasks/${encodeURIComponent(id)}/approve`, {
      method: "POST",
    }).then(() => undefined),

  rejectTask: (id: string): Promise<void> =>
    request(`/tasks/${encodeURIComponent(id)}/reject`, {
      method: "POST",
    }).then(() => undefined),

  holdTask: (id: string): Promise<void> =>
    request(`/tasks/${encodeURIComponent(id)}/hold`, {
      method: "POST",
    }).then(() => undefined),

  reassignTask: (taskId: string, mode: "ai" | "human"): Promise<void> =>
    request(`/tasks/${encodeURIComponent(taskId)}/reassign`, {
      method: "POST",
      body: JSON.stringify({ mode }),
    }).then(() => undefined),

  refresh: (): Promise<void> =>
    request("/refresh", { method: "POST" }).then(() => undefined),

  fetchSubAgents: (): Promise<SubAgentTask[]> =>
    request<{ subAgents: SubAgentTask[] }>("/sub-agents").then(
      (r) => r.subAgents,
    ),

  fetchMemoryEntries: (): Promise<MemoryEntry[]> =>
    request<{ entries: MemoryEntry[] }>("/memory").then((r) => r.entries),

  fetchShortTermMemoryEntries: (
    boundary: Boundary,
  ): Promise<ShortTermMemoryEntry[]> =>
    request<{ entries: ShortTermMemoryEntry[] }>(
      `/ambient/memory/short-term?boundary=${encodeURIComponent(boundary)}`,
    ).then((r) => r.entries),

  fetchLongTermMemoryEntries: (
    boundary: Boundary,
  ): Promise<LongTermMemoryEntry[]> =>
    request<{ entries: LongTermMemoryEntry[] }>(
      `/ambient/memory/long-term?boundary=${encodeURIComponent(boundary)}`,
    ).then((r) => r.entries),

  deleteMemoryEntry: (key: string): Promise<void> =>
    request(`/memory/${encodeURIComponent(key)}`, {
      method: "DELETE",
    }).then(() => undefined),

  fetchPromotionCandidates: (
    boundary?: Boundary,
  ): Promise<PromotionCandidate[]> =>
    request<{ ok: true; candidates: PromotionCandidate[] }>(
      `/ambient/memory/promotion-candidates${boundary ? `?boundary=${encodeURIComponent(boundary)}` : ""}`,
    ).then((r) => r.candidates),

  promoteMemory: (requestBody: {
    entryIds: string[];
    fact: string;
    kind: LongTermMemoryKind;
  }): Promise<LongTermMemoryEntry> =>
    request<{ ok: true; entry: LongTermMemoryEntry }>(
      "/ambient/memory/promote",
      {
        method: "POST",
        body: JSON.stringify(requestBody),
      },
    ).then((r) => r.entry),

  rejectPromotionCandidate: (
    candidateId: string,
  ): Promise<PromotionCandidate> =>
    request<{ ok: true; candidate: PromotionCandidate }>(
      `/ambient/memory/promotion-candidates/${encodeURIComponent(candidateId)}/reject`,
      {
        method: "POST",
      },
    ).then((r) => r.candidate),

  createShortTermMemory: (
    requestBody: AmbientCreateShortTermMemoryRequest,
  ): Promise<ShortTermMemoryEntry> =>
    request<{ ok: true; entry: ShortTermMemoryEntry }>(
      "/ambient/memory/short-term",
      {
        method: "POST",
        body: JSON.stringify(requestBody),
      },
    ).then((r) => r.entry),

  fetchAuditLog: (options?: {
    taskId?: string;
    boundary?: Boundary;
    limit?: number;
  }): Promise<AuditLogEntry[]> => {
    const params = new URLSearchParams();
    if (options?.taskId) params.set("taskId", options.taskId);
    if (options?.boundary) params.set("boundary", options.boundary);
    if (options?.limit) params.set("limit", String(options.limit));
    const qs = params.toString();
    return request<{ ok: true; entries: AuditLogEntry[] }>(
      `/audit-log${qs ? `?${qs}` : ""}`,
    ).then((r) => r.entries);
  },
};
