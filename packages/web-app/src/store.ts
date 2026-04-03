import type {
  AmbientTask,
  Boundary,
  ConnectorConfiguration,
  ExecutorResult,
  HeartbeatSummary,
  LongTermMemoryEntry,
  MemoryEntry,
  MemoryTier,
  RuntimeSnapshot,
  ShortTermMemoryEntry,
  SubAgentTask,
  TaskPacket,
  TaskMarkdown,
  TriageResult,
} from "@symphony/shared";
import { create } from "zustand";

export type ViewId = "dashboard" | "triage" | "tasks" | "sub-agents" | "memory";

export interface SymphonyStore {
  tasks: TaskMarkdown[];
  ambientTasks: AmbientTask[];
  connectorConfigurations: ConnectorConfiguration[];
  executorPackets: TaskPacket[];
  executorResults: ExecutorResult[];
  snapshot: RuntimeSnapshot | null;
  triageQueue: TriageResult[];
  heartbeat: HeartbeatSummary | null;
  wsConnected: boolean;
  currentView: ViewId;
  subAgents: SubAgentTask[];
  memoryEntries: MemoryEntry[];
  selectedBoundary: Boundary;
  selectedMemoryTier: MemoryTier;
  shortTermMemoryEntries: ShortTermMemoryEntry[];
  longTermMemoryEntries: LongTermMemoryEntry[];
  approvalQueue: AmbientTask[];
  ambiguousQueue: AmbientTask[];
  setTasks: (tasks: TaskMarkdown[]) => void;
  setAmbientTasks: (tasks: AmbientTask[]) => void;
  setConnectorConfigurations: (configurations: ConnectorConfiguration[]) => void;
  setExecutorPackets: (packets: TaskPacket[]) => void;
  setExecutorResults: (results: ExecutorResult[]) => void;
  upsertConnectorConfiguration: (configuration: ConnectorConfiguration) => void;
  upsertAmbientTask: (task: AmbientTask) => void;
  setSnapshot: (snapshot: RuntimeSnapshot) => void;
  addTriageItem: (item: TriageResult) => void;
  removeTriageItem: (taskId: string) => void;
  setHeartbeat: (heartbeat: HeartbeatSummary) => void;
  setView: (view: ViewId) => void;
  setWsConnected: (connected: boolean) => void;
  setSubAgents: (agents: SubAgentTask[]) => void;
  setMemoryEntries: (entries: MemoryEntry[]) => void;
  setSelectedBoundary: (boundary: Boundary) => void;
  setSelectedMemoryTier: (tier: MemoryTier) => void;
  setShortTermMemoryEntries: (entries: ShortTermMemoryEntry[]) => void;
  setLongTermMemoryEntries: (entries: LongTermMemoryEntry[]) => void;
  setApprovalQueue: (tasks: AmbientTask[]) => void;
  setAmbiguousQueue: (tasks: AmbientTask[]) => void;
}

export const useSymphonyStore = create<SymphonyStore>((set) => ({
  tasks: [],
  ambientTasks: [],
  connectorConfigurations: [],
  executorPackets: [],
  executorResults: [],
  snapshot: null,
  triageQueue: [],
  heartbeat: null,
  wsConnected: false,
  currentView: "dashboard",
  subAgents: [],
  memoryEntries: [],
  selectedBoundary: "work",
  selectedMemoryTier: "short_term",
  shortTermMemoryEntries: [],
  longTermMemoryEntries: [],
  approvalQueue: [],
  ambiguousQueue: [],

  setTasks: (tasks) => set({ tasks }),

  setAmbientTasks: (ambientTasks) => set({ ambientTasks }),

  setConnectorConfigurations: (connectorConfigurations) =>
    set({ connectorConfigurations }),

  setExecutorPackets: (executorPackets) => set({ executorPackets }),

  setExecutorResults: (executorResults) => set({ executorResults }),

  upsertConnectorConfiguration: (configuration) =>
    set((state) => {
      const existingIndex = state.connectorConfigurations.findIndex(
        (entry) => entry.id === configuration.id,
      );
      if (existingIndex === -1) {
        return {
          connectorConfigurations: [
            ...state.connectorConfigurations,
            configuration,
          ],
        };
      }

      const nextConnectorConfigurations = [...state.connectorConfigurations];
      nextConnectorConfigurations[existingIndex] = configuration;
      return { connectorConfigurations: nextConnectorConfigurations };
    }),

  upsertAmbientTask: (task) =>
    set((state) => {
      const existingIndex = state.ambientTasks.findIndex((t) => t.id === task.id);
      if (existingIndex === -1) {
        return { ambientTasks: [...state.ambientTasks, task] };
      }

      const nextAmbientTasks = [...state.ambientTasks];
      nextAmbientTasks[existingIndex] = task;
      return { ambientTasks: nextAmbientTasks };
    }),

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

  setSelectedBoundary: (selectedBoundary) => set({ selectedBoundary }),

  setSelectedMemoryTier: (selectedMemoryTier) => set({ selectedMemoryTier }),

  setShortTermMemoryEntries: (shortTermMemoryEntries) =>
    set({ shortTermMemoryEntries }),

  setLongTermMemoryEntries: (longTermMemoryEntries) =>
    set({ longTermMemoryEntries }),

  setApprovalQueue: (approvalQueue) => set({ approvalQueue }),

  setAmbiguousQueue: (ambiguousQueue) => set({ ambiguousQueue }),
}));
