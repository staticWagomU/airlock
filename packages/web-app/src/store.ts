import type {
  HeartbeatSummary,
  RuntimeSnapshot,
  TaskMarkdown,
  TriageResult,
} from "@symphony/shared";
import { create } from "zustand";

export type ViewId = "dashboard" | "triage" | "tasks";

export interface SymphonyStore {
  tasks: TaskMarkdown[];
  snapshot: RuntimeSnapshot | null;
  triageQueue: TriageResult[];
  heartbeat: HeartbeatSummary | null;
  wsConnected: boolean;
  currentView: ViewId;
  setTasks: (tasks: TaskMarkdown[]) => void;
  setSnapshot: (snapshot: RuntimeSnapshot) => void;
  addTriageItem: (item: TriageResult) => void;
  removeTriageItem: (taskId: string) => void;
  setHeartbeat: (heartbeat: HeartbeatSummary) => void;
  setView: (view: ViewId) => void;
  setWsConnected: (connected: boolean) => void;
}

export const useSymphonyStore = create<SymphonyStore>((set) => ({
  tasks: [],
  snapshot: null,
  triageQueue: [],
  heartbeat: null,
  wsConnected: false,
  currentView: "dashboard",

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
}));
