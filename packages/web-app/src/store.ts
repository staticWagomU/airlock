import type {
  AmbientTask,
  AuditLogEntry,
  Boundary,
  ConnectorConfiguration,
  ExecutorResult,
  HeartbeatSummary,
  LongTermMemoryEntry,
  MemoryEntry,
  MemoryTier,
  PromotionCandidate,
  Run,
  RuntimeSnapshot,
  ShortTermMemoryEntry,
  SubAgentTask,
  TaskMarkdown,
  TaskPacket,
  TriageResult,
  UsageSummary,
} from "@airlock/shared";
import { create } from "zustand";

export type ViewId =
  | "dashboard"
  | "triage"
  | "tasks"
  | "mobile"
  | "sub-agents"
  | "memory";

export interface AirlockStore {
  tasks: TaskMarkdown[];
  ambientTasks: AmbientTask[];
  connectorConfigurations: ConnectorConfiguration[];
  executorPackets: TaskPacket[];
  executorResults: ExecutorResult[];
  ambientRuns: Run[];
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
  selectedAmbientTaskId: string;
  selectedRunId: string;
  promotionCandidates: PromotionCandidate[];
  agentLogs: Array<{
    taskId: string;
    sessionId: string;
    message: string;
    timestamp: string;
  }>;
  auditLogEntries: AuditLogEntry[];
  escalations: Array<{
    taskId: string;
    reason: string;
    severity: "info" | "warning" | "critical";
    timestamp: string;
  }>;
  usageSummary: UsageSummary | null;
  setTasks: (tasks: TaskMarkdown[]) => void;
  setAmbientTasks: (tasks: AmbientTask[]) => void;
  setConnectorConfigurations: (
    configurations: ConnectorConfiguration[],
  ) => void;
  setExecutorPackets: (packets: TaskPacket[]) => void;
  setExecutorResults: (results: ExecutorResult[]) => void;
  setAmbientRuns: (runs: Run[]) => void;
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
  setSelectedAmbientTaskId: (id: string) => void;
  setSelectedRunId: (id: string) => void;
  setPromotionCandidates: (candidates: PromotionCandidate[]) => void;
  addAgentLog: (log: {
    taskId: string;
    sessionId: string;
    message: string;
    timestamp: string;
  }) => void;
  setAuditLogEntries: (entries: AuditLogEntry[]) => void;
  addEscalation: (e: {
    taskId: string;
    reason: string;
    severity: string;
    timestamp: string;
  }) => void;
  clearEscalations: () => void;
  setUsageSummary: (usage: UsageSummary) => void;
}

export const useAirlockStore = create<AirlockStore>((set) => ({
  tasks: [],
  ambientTasks: [],
  connectorConfigurations: [],
  executorPackets: [],
  executorResults: [],
  ambientRuns: [],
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
  selectedAmbientTaskId: "",
  selectedRunId: "",
  promotionCandidates: [],
  agentLogs: [],
  auditLogEntries: [],
  escalations: [],
  usageSummary: null,

  setTasks: (tasks) => set({ tasks }),

  setAmbientTasks: (ambientTasks) => set({ ambientTasks }),

  setConnectorConfigurations: (connectorConfigurations) =>
    set({ connectorConfigurations }),

  setExecutorPackets: (executorPackets) => set({ executorPackets }),

  setExecutorResults: (executorResults) => set({ executorResults }),
  setAmbientRuns: (ambientRuns) => set({ ambientRuns }),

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
      const existingIndex = state.ambientTasks.findIndex(
        (t) => t.id === task.id,
      );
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

  setSelectedAmbientTaskId: (selectedAmbientTaskId) =>
    set({ selectedAmbientTaskId }),
  setSelectedRunId: (selectedRunId) => set({ selectedRunId }),

  setPromotionCandidates: (promotionCandidates) => set({ promotionCandidates }),

  addAgentLog: (log) =>
    set((state) => {
      const next = [...state.agentLogs, log];
      return { agentLogs: next.length > 500 ? next.slice(-500) : next };
    }),

  setAuditLogEntries: (auditLogEntries) => set({ auditLogEntries }),

  addEscalation: (e) =>
    set((state) => {
      const entry = {
        taskId: e.taskId,
        reason: e.reason,
        severity: e.severity as "info" | "warning" | "critical",
        timestamp: e.timestamp,
      };
      const next = [...state.escalations, entry];
      return { escalations: next.length > 50 ? next.slice(-50) : next };
    }),

  clearEscalations: () => set({ escalations: [] }),

  setUsageSummary: (usageSummary) => set({ usageSummary }),
}));
