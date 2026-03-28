import type {
  HeartbeatSummary,
  MemoryEntry,
  RuntimeSnapshot,
  SubAgentTask,
  TaskMarkdown,
  TriageResult,
} from "@symphony/shared";
import { create } from "zustand";

export type ViewId = "dashboard" | "triage" | "tasks" | "sub-agents" | "memory";

export interface SymphonyStore {
  tasks: TaskMarkdown[];
  snapshot: RuntimeSnapshot | null;
  triageQueue: TriageResult[];
  heartbeat: HeartbeatSummary | null;
  wsConnected: boolean;
  currentView: ViewId;
  subAgents: SubAgentTask[];
  memoryEntries: MemoryEntry[];
  setTasks: (tasks: TaskMarkdown[]) => void;
  setSnapshot: (snapshot: RuntimeSnapshot) => void;
  addTriageItem: (item: TriageResult) => void;
  removeTriageItem: (taskId: string) => void;
  setHeartbeat: (heartbeat: HeartbeatSummary) => void;
  setView: (view: ViewId) => void;
  setWsConnected: (connected: boolean) => void;
  setSubAgents: (agents: SubAgentTask[]) => void;
  setMemoryEntries: (entries: MemoryEntry[]) => void;
}

export const useSymphonyStore = create<SymphonyStore>((set) => ({
  tasks: [],
  snapshot: null,
  triageQueue: [],
  heartbeat: null,
  wsConnected: false,
  currentView: "dashboard",
  subAgents: [],
  memoryEntries: [],

  setTasks: (tasks) => set({ tasks }),

  setSnapshot: (snapshot) => set({ snapshot }),

  setHeartbeat: (heartbeat) => set({ heartbeat }),

  addTriageItem: (item) =>
    set((state) => ({
      triageQueue: [...state.triageQueue, item],
    })),

  removeTriageItem: (taskId) =>
    set((state) => ({
      triageQueue: state.triageQueue.filter(
        (r) => r.entry.description !== taskId,
      ),
    })),

  setView: (view) => set({ currentView: view }),

  setWsConnected: (connected) => set({ wsConnected: connected }),

  setSubAgents: (agents) => set({ subAgents: agents }),

  setMemoryEntries: (entries) => set({ memoryEntries: entries }),
}));
