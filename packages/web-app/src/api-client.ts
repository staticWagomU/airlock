import type {
  MemoryEntry,
  RuntimeSnapshot,
  SubAgentTask,
  TaskMarkdown,
} from "@symphony/shared";

const BASE_URL = "/api/v1";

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
  fetchState: (): Promise<RuntimeSnapshot> => request("/state"),

  fetchTasks: (): Promise<TaskMarkdown[]> =>
    request<{ tasks: TaskMarkdown[] }>("/tasks").then((r) => r.tasks),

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

  refresh: (): Promise<void> =>
    request("/refresh", { method: "POST" }).then(() => undefined),

  fetchSubAgents: (): Promise<SubAgentTask[]> =>
    request<{ subAgents: SubAgentTask[] }>("/sub-agents").then(
      (r) => r.subAgents,
    ),

  fetchMemoryEntries: (): Promise<MemoryEntry[]> =>
    request<{ entries: MemoryEntry[] }>("/memory").then((r) => r.entries),

  deleteMemoryEntry: (key: string): Promise<void> =>
    request(`/memory/${encodeURIComponent(key)}`, {
      method: "DELETE",
    }).then(() => undefined),
};
