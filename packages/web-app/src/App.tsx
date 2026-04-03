import type {
  AmbientTask,
  Boundary,
  ConnectorConfiguration,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
} from "@symphony/shared";
import {
  AmbientCaptureForm,
  AmbientMemoryViewer,
  AmbientReviewPanel,
  AmbientTaskList,
  ConnectorConfigurationPanel,
  Dashboard,
  Layout,
  MemoryViewer,
  SubAgentPanel,
  TaskList,
  TriageView,
} from "@symphony/ui";
import { useEffect, useRef } from "react";
import "./app.css";
import { apiClient } from "./api-client.js";
import { useSymphonyStore } from "./store.js";
import { createWsClient } from "./ws-client.js";

interface LocalControlPlaneSnapshot {
  selectedBoundary: Boundary;
  ambientTasks: AmbientTask[];
  connectorConfigurations: ConnectorConfiguration[];
  shortTermMemoryEntries: ShortTermMemoryEntry[];
  longTermMemoryEntries: LongTermMemoryEntry[];
  approvalQueue: AmbientTask[];
  ambiguousQueue: AmbientTask[];
  updatedAt: string;
}

interface SymphonyBridge {
  getLocalControlPlaneState?: () => Promise<LocalControlPlaneSnapshot | null>;
  setLocalControlPlaneBoundary?: (
    boundary: Boundary,
  ) => Promise<LocalControlPlaneSnapshot | null>;
  ingestTextCapture?: (
    input: string,
    boundary: Boundary,
  ) => Promise<LocalControlPlaneSnapshot | null>;
  onLocalControlPlaneState?: (
    callback: (snapshot: LocalControlPlaneSnapshot) => void,
  ) => void;
}

function getSymphonyBridge(): SymphonyBridge | null {
  const browserGlobal = globalThis as typeof globalThis & {
    symphonyBridge?: SymphonyBridge;
  };
  return browserGlobal.symphonyBridge ?? null;
}

function getWsUrl(): string {
  const browserConfig = globalThis as typeof globalThis & {
    __SYMPHONY_CONFIG__?: { serverUrl?: string };
  };

  if (
    typeof window !== "undefined" &&
    browserConfig.__SYMPHONY_CONFIG__ != null
  ) {
    const cfg = browserConfig.__SYMPHONY_CONFIG__;
    if (cfg.serverUrl) {
      return `${cfg.serverUrl.replace(/^http/, "ws")}/ws`;
    }
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/ws`;
}

export function App() {
  const currentView = useSymphonyStore((s) => s.currentView);
  const setView = useSymphonyStore((s) => s.setView);
  const snapshot = useSymphonyStore((s) => s.snapshot);
  const tasks = useSymphonyStore((s) => s.tasks);
  const ambientTasks = useSymphonyStore((s) => s.ambientTasks);
  const connectorConfigurations = useSymphonyStore(
    (s) => s.connectorConfigurations,
  );
  const triageQueue = useSymphonyStore((s) => s.triageQueue);
  const removeTriageItem = useSymphonyStore((s) => s.removeTriageItem);
  const subAgents = useSymphonyStore((s) => s.subAgents);
  const setSubAgents = useSymphonyStore((s) => s.setSubAgents);
  const memoryEntries = useSymphonyStore((s) => s.memoryEntries);
  const setMemoryEntries = useSymphonyStore((s) => s.setMemoryEntries);
  const selectedBoundary = useSymphonyStore((s) => s.selectedBoundary);
  const setSelectedBoundary = useSymphonyStore((s) => s.setSelectedBoundary);
  const selectedMemoryTier = useSymphonyStore((s) => s.selectedMemoryTier);
  const setSelectedMemoryTier = useSymphonyStore((s) => s.setSelectedMemoryTier);
  const shortTermMemoryEntries = useSymphonyStore(
    (s) => s.shortTermMemoryEntries,
  );
  const longTermMemoryEntries = useSymphonyStore(
    (s) => s.longTermMemoryEntries,
  );
  const setAmbientTasks = useSymphonyStore((s) => s.setAmbientTasks);
  const setConnectorConfigurations = useSymphonyStore(
    (s) => s.setConnectorConfigurations,
  );
  const setShortTermMemoryEntries = useSymphonyStore(
    (s) => s.setShortTermMemoryEntries,
  );
  const setLongTermMemoryEntries = useSymphonyStore(
    (s) => s.setLongTermMemoryEntries,
  );
  const approvalQueue = useSymphonyStore((s) => s.approvalQueue);
  const ambiguousQueue = useSymphonyStore((s) => s.ambiguousQueue);
  const setApprovalQueue = useSymphonyStore((s) => s.setApprovalQueue);
  const setAmbiguousQueue = useSymphonyStore((s) => s.setAmbiguousQueue);
  const setSnapshot = useSymphonyStore((s) => s.setSnapshot);
  const setTasks = useSymphonyStore((s) => s.setTasks);

  function applyLocalControlPlaneSnapshot(snapshot: LocalControlPlaneSnapshot) {
    setSelectedBoundary(snapshot.selectedBoundary);
    setAmbientTasks(snapshot.ambientTasks);
    setConnectorConfigurations(snapshot.connectorConfigurations);
    setShortTermMemoryEntries(snapshot.shortTermMemoryEntries);
    setLongTermMemoryEntries(snapshot.longTermMemoryEntries);
    setApprovalQueue(snapshot.approvalQueue);
    setAmbiguousQueue(snapshot.ambiguousQueue);
  }

  // Initial data fetch + WebSocket connection
  const wsRef = useRef<ReturnType<typeof createWsClient> | null>(null);
  useEffect(() => {
    apiClient
      .fetchState()
      .then(setSnapshot)
      .catch(() => {});
    apiClient
      .fetchTasks()
      .then(setTasks)
      .catch(() => {});

    const store = useSymphonyStore.getState();
    const ws = createWsClient(getWsUrl(), store);
    ws.connect();
    wsRef.current = ws;
    return () => ws.disconnect();
  }, [setSnapshot, setTasks]);

  // Fetch sub-agents when navigating to the sub-agents view
  useEffect(() => {
    if (currentView === "sub-agents") {
      apiClient
        .fetchSubAgents()
        .then(setSubAgents)
        .catch(() => {});
    }
  }, [currentView, setSubAgents]);

  // Fetch memory entries when navigating to the memory view
  useEffect(() => {
    if (currentView === "memory") {
      apiClient
        .fetchMemoryEntries()
        .then(setMemoryEntries)
        .catch(() => {});
    }
  }, [currentView, setMemoryEntries]);

  useEffect(() => {
    const symphonyBridge = getSymphonyBridge();
    if (!symphonyBridge?.getLocalControlPlaneState) {
      return;
    }

    symphonyBridge
      .getLocalControlPlaneState()
      .then((snapshot) => {
        if (snapshot) {
          applyLocalControlPlaneSnapshot(snapshot);
        }
      })
      .catch(() => {});

    symphonyBridge.onLocalControlPlaneState?.((snapshot) => {
      applyLocalControlPlaneSnapshot(snapshot);
    });
  }, [
    setAmbientTasks,
    setApprovalQueue,
    setAmbiguousQueue,
    setConnectorConfigurations,
    setLongTermMemoryEntries,
    setSelectedBoundary,
    setShortTermMemoryEntries,
  ]);

  useEffect(() => {
    const symphonyBridge = getSymphonyBridge();
    if (symphonyBridge?.getLocalControlPlaneState) {
      return;
    }

    if (currentView === "tasks") {
      apiClient
        .fetchAmbientTasks(selectedBoundary)
        .then(setAmbientTasks)
        .catch(() => {});
    }
  }, [currentView, selectedBoundary, setAmbientTasks]);

  useEffect(() => {
    const symphonyBridge = getSymphonyBridge();
    if (symphonyBridge?.getLocalControlPlaneState) {
      return;
    }

    if (currentView === "memory") {
      apiClient
        .fetchShortTermMemoryEntries(selectedBoundary)
        .then(setShortTermMemoryEntries)
        .catch(() => {});
      apiClient
        .fetchLongTermMemoryEntries(selectedBoundary)
        .then(setLongTermMemoryEntries)
        .catch(() => {});
    }
  }, [
    currentView,
    selectedBoundary,
    setLongTermMemoryEntries,
    setShortTermMemoryEntries,
  ]);

  function handleApprove(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleReject(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleHold(_taskId: string) {
    // Hold keeps in queue but visually marks it
  }

  function handleDeleteMemory(key: string) {
    apiClient
      .deleteMemoryEntry(key)
      .then(() => {
        setMemoryEntries(memoryEntries.filter((e) => e.key !== key));
      })
      .catch(() => {});
  }

  async function handleBoundaryChange(boundary: Boundary) {
    const symphonyBridge = getSymphonyBridge();
    if (symphonyBridge?.setLocalControlPlaneBoundary) {
      const snapshot =
        await symphonyBridge.setLocalControlPlaneBoundary(boundary);
      if (snapshot) {
        applyLocalControlPlaneSnapshot(snapshot);
        return;
      }
    }

    setSelectedBoundary(boundary);
  }

  async function handleQuickCapture(input: string, boundary: Boundary) {
    const symphonyBridge = getSymphonyBridge();
    if (!symphonyBridge?.ingestTextCapture) {
      return;
    }

    const snapshot = await symphonyBridge.ingestTextCapture(input, boundary);
    if (snapshot) {
      applyLocalControlPlaneSnapshot(snapshot);
    }
  }

  return (
    <Layout currentView={currentView} onNavigate={setView}>
      {currentView === "dashboard" && (
        <div className="space-y-6">
          <Dashboard snapshot={snapshot} tasks={tasks} />
          <ConnectorConfigurationPanel
            selectedBoundary={selectedBoundary}
            configurations={connectorConfigurations}
          />
        </div>
      )}
      {currentView === "triage" && (
        <div className="space-y-6">
          <AmbientReviewPanel
            approvalQueue={approvalQueue}
            ambiguousQueue={ambiguousQueue}
          />
          <TriageView
            queue={triageQueue}
            onApprove={handleApprove}
            onReject={handleReject}
            onHold={handleHold}
          />
        </div>
      )}
      {currentView === "tasks" && (
        <div className="space-y-6">
          <AmbientCaptureForm
            defaultBoundary={selectedBoundary}
            enabled={Boolean(getSymphonyBridge()?.ingestTextCapture)}
            onSubmit={handleQuickCapture}
          />
          <AmbientTaskList
            tasks={ambientTasks}
            selectedBoundary={selectedBoundary}
            onBoundaryChange={(boundary) => {
              void handleBoundaryChange(boundary);
            }}
          />
          {tasks.length > 0 ? (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#374151]">
                Legacy Executor Tasks
              </h2>
              <TaskList tasks={tasks} />
            </div>
          ) : null}
        </div>
      )}
      {currentView === "sub-agents" && <SubAgentPanel subAgents={subAgents} />}
      {currentView === "memory" && (
        <div className="space-y-6">
          <AmbientMemoryViewer
            selectedBoundary={selectedBoundary}
            selectedTier={selectedMemoryTier}
            shortTermEntries={shortTermMemoryEntries}
            longTermEntries={longTermMemoryEntries}
            onBoundaryChange={(boundary) => {
              void handleBoundaryChange(boundary);
            }}
            onTierChange={setSelectedMemoryTier}
          />
          {memoryEntries.length > 0 ? (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#374151]">
                Legacy Memory Store
              </h2>
              <MemoryViewer
                entries={memoryEntries}
                onDelete={handleDeleteMemory}
              />
            </div>
          ) : null}
        </div>
      )}
    </Layout>
  );
}
