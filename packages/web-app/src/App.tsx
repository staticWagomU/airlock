import type {
  AmbientControlPlaneSnapshot,
  AmbientTask,
  Boundary,
  ConnectorCapabilityMode,
  ConnectorConfiguration,
  ExecutionTarget,
  LongTermMemoryEntry,
  ShortTermMemoryEntry,
  ShortTermMemoryKind,
} from "@symphony/shared";
import {
  sanitizeConnectorConfiguration,
} from "@symphony/shared";
import {
  AgentLogPanel,
  AuditLogPanel,
  AmbientCaptureForm,
  AmbientDispatchPanel,
  AmbientMemoryViewer,
  AmbientReviewPanel,
  AmbientTaskList,
  ConnectorConfigurationPanel,
  Dashboard,
  EscalationBanner,
  ExecutorQueuePanel,
  Layout,
  MemoryPromotionPanel,
  MemoryViewer,
  ReadOnlyConnectorPanel,
  ShortTermMemoryCreateForm,
  SubAgentPanel,
  TaskDetailPanel,
  TaskList,
  TriageView,
  UsageSummaryPanel,
} from "@symphony/ui";
import { useEffect, useRef, useState } from "react";
import "./app.css";
import { apiClient } from "./api-client.js";
import { useSymphonyStore } from "./store.js";
import { createWsClient } from "./ws-client.js";

interface SymphonyBridge {
  getLocalControlPlaneState?: () => Promise<AmbientControlPlaneSnapshot | null>;
  setLocalControlPlaneBoundary?: (
    boundary: Boundary,
  ) => Promise<AmbientControlPlaneSnapshot | null>;
  upsertConnectorConfiguration?: (
    configuration: ConnectorConfiguration,
  ) => Promise<AmbientControlPlaneSnapshot | null>;
  ingestTextCapture?: (
    input: string,
    boundary: Boundary,
  ) => Promise<AmbientControlPlaneSnapshot | null>;
  onLocalControlPlaneState?: (
    callback: (snapshot: AmbientControlPlaneSnapshot) => void,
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
  const executorPackets = useSymphonyStore((s) => s.executorPackets);
  const executorResults = useSymphonyStore((s) => s.executorResults);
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
  const setExecutorPackets = useSymphonyStore((s) => s.setExecutorPackets);
  const setExecutorResults = useSymphonyStore((s) => s.setExecutorResults);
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
  const selectedAmbientTaskId = useSymphonyStore((s) => s.selectedAmbientTaskId);
  const setSelectedAmbientTaskId = useSymphonyStore((s) => s.setSelectedAmbientTaskId);
  const promotionCandidates = useSymphonyStore((s) => s.promotionCandidates);
  const setPromotionCandidates = useSymphonyStore((s) => s.setPromotionCandidates);
  const agentLogs = useSymphonyStore((s) => s.agentLogs);
  const auditLogEntries = useSymphonyStore((s) => s.auditLogEntries);
  const setAuditLogEntries = useSymphonyStore((s) => s.setAuditLogEntries);
  const escalations = useSymphonyStore((s) => s.escalations);
  const clearEscalations = useSymphonyStore((s) => s.clearEscalations);
  const usageSummary = useSymphonyStore((s) => s.usageSummary);
  const setSnapshot = useSymphonyStore((s) => s.setSnapshot);
  const setTasks = useSymphonyStore((s) => s.setTasks);
  const [selectedDispatchTaskId, setSelectedDispatchTaskId] = useState("");
  const [dispatchRepoPath, setDispatchRepoPath] = useState("");
  const [dispatchBranch, setDispatchBranch] = useState("");
  const [dispatchTitle, setDispatchTitle] = useState("");
  const [dispatchDescription, setDispatchDescription] = useState("");
  const [dispatchSuccessCriteria, setDispatchSuccessCriteria] = useState("");
  const [dispatchRelevantFacts, setDispatchRelevantFacts] = useState("");
  const [dispatchRelatedLinks, setDispatchRelatedLinks] = useState("");
  const [dispatchTarget, setDispatchTarget] =
    useState<ExecutionTarget>("remote");
  const [refreshing, setRefreshing] = useState(false);
  const [readOnlyConnectors, setReadOnlyConnectors] = useState<
    Array<{
      kind: "email" | "slack" | "calendar" | "line_works";
      accessProfile: "read-only" | "draft-only";
    }>
  >([]);
  const [ingestingConnectorKind, setIngestingConnectorKind] = useState<
    "email" | "slack" | "calendar" | "line_works" | null
  >(null);

  function splitMultiline(value: string): string[] {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  function applyLocalControlPlaneSnapshot(snapshot: AmbientControlPlaneSnapshot) {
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
        .fetchAmbientControlPlane(selectedBoundary)
        .then(applyLocalControlPlaneSnapshot)
        .catch(() => {});
    }
  }, [
    currentView,
    selectedBoundary,
    setAmbientTasks,
    setApprovalQueue,
    setAmbiguousQueue,
  ]);

  useEffect(() => {
    if (currentView === "tasks") {
      apiClient
        .fetchExecutorPackets(selectedBoundary)
        .then(setExecutorPackets)
        .catch(() => {});
      apiClient
        .fetchExecutorResults(selectedBoundary)
        .then(setExecutorResults)
        .catch(() => {});
    }
  }, [
    currentView,
    selectedBoundary,
    setExecutorPackets,
    setExecutorResults,
  ]);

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
      apiClient
        .fetchPromotionCandidates(selectedBoundary)
        .then(setPromotionCandidates)
        .catch(() => {});
    }
  }, [
    currentView,
    selectedBoundary,
    setLongTermMemoryEntries,
    setPromotionCandidates,
    setShortTermMemoryEntries,
  ]);

  useEffect(() => {
    if (currentView !== "dashboard") return;
    apiClient
      .fetchReadOnlyConnectors(selectedBoundary)
      .then(setReadOnlyConnectors)
      .catch(() => {});
    apiClient
      .fetchAuditLog({ boundary: selectedBoundary, limit: 50 })
      .then(setAuditLogEntries)
      .catch(() => {});
    const symphonyBridge = getSymphonyBridge();
    if (!symphonyBridge?.getLocalControlPlaneState) {
      apiClient
        .fetchAmbientControlPlane(selectedBoundary)
        .then(applyLocalControlPlaneSnapshot)
        .catch(() => {});
    }
  }, [currentView, selectedBoundary, setConnectorConfigurations, setAuditLogEntries]);

  function handleApprove(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleReject(taskId: string) {
    removeTriageItem(taskId);
  }

  function handleHold(_taskId: string) {
    // Hold keeps in queue but visually marks it
  }

  async function refreshAmbientTasks(boundary: Boundary) {
    const snapshot = await apiClient.fetchAmbientControlPlane(boundary);
    applyLocalControlPlaneSnapshot(snapshot);
  }

  async function handleApproveAmbientTask(
    taskId: string,
    boundary?: "work" | "private",
  ) {
    await apiClient.approveAmbientTask(taskId, boundary ? { boundary } : {});
    await refreshAmbientTasks(selectedBoundary);
  }

  async function handleRejectAmbientTask(taskId: string) {
    await apiClient.rejectAmbientTask(taskId);
    await refreshAmbientTasks(selectedBoundary);
  }

  async function handleHoldAmbientTask(taskId: string) {
    await apiClient.holdAmbientTask(taskId);
    await refreshAmbientTasks(selectedBoundary);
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

  useEffect(() => {
    if (ambientTasks.length === 0) {
      setSelectedDispatchTaskId("");
      return;
    }

    if (!ambientTasks.some((task) => task.id === selectedDispatchTaskId)) {
      setSelectedDispatchTaskId(ambientTasks[0]?.id ?? "");
    }
  }, [ambientTasks, selectedDispatchTaskId]);

  useEffect(() => {
    const selectedTask = ambientTasks.find(
      (task) => task.id === selectedDispatchTaskId,
    );
    if (!selectedTask) return;

    setDispatchTitle(selectedTask.original.title ?? selectedTask.original.text);
    setDispatchDescription(
      selectedTask.enrichment.summary ?? selectedTask.original.text,
    );
    setDispatchBranch("");
    setDispatchSuccessCriteria(selectedTask.enrichment.nextActions.join("\n"));
    setDispatchRelevantFacts(
      selectedTask.evidence.map((entry) => entry.rationale).join("\n"),
    );
    setDispatchRelatedLinks(selectedTask.enrichment.relatedLinks.join("\n"));
  }, [ambientTasks, selectedDispatchTaskId]);

  async function handleQuickCapture(input: string, boundary: Boundary) {
    const symphonyBridge = getSymphonyBridge();
    if (!symphonyBridge?.ingestTextCapture) {
      await apiClient.ingestAmbientTasks({ input, boundary });
      const snapshot = await apiClient.fetchAmbientControlPlane(selectedBoundary);
      applyLocalControlPlaneSnapshot(snapshot);
      return;
    }

    const snapshot = await symphonyBridge.ingestTextCapture(input, boundary);
    if (snapshot) {
      applyLocalControlPlaneSnapshot(snapshot);
    }
  }

  async function handleConnectorConfigurationUpdate(
    configuration: ConnectorConfiguration,
  ) {
    const sanitized = sanitizeConnectorConfiguration(configuration);
    const symphonyBridge = getSymphonyBridge();
    if (symphonyBridge?.upsertConnectorConfiguration) {
      const snapshot =
        await symphonyBridge.upsertConnectorConfiguration(sanitized);
      if (snapshot) {
        applyLocalControlPlaneSnapshot(snapshot);
        return;
      }
    }

    apiClient
      .upsertConnectorConfiguration(sanitized)
      .then((configuration) => {
        useSymphonyStore.getState().upsertConnectorConfiguration(configuration);
      })
      .catch(() => {
        useSymphonyStore.getState().upsertConnectorConfiguration(sanitized);
      });
  }

  async function handleIngestReadOnlyConnector(
    kind: "email" | "slack" | "calendar" | "line_works",
  ) {
    setIngestingConnectorKind(kind);
    try {
      await apiClient.ingestReadOnlyConnector(kind, {
        boundary: selectedBoundary,
      });
      await refreshAmbientTasks(selectedBoundary);
    } finally {
      setIngestingConnectorKind(null);
    }
  }

  async function handleToggleConnectorEnabled(
    configuration: ConnectorConfiguration,
  ) {
    await handleConnectorConfigurationUpdate({
      ...configuration,
      enabled: !configuration.enabled,
      source: "user",
    });
  }

  async function handleToggleConnectorMode(
    configuration: ConnectorConfiguration,
    mode: ConnectorCapabilityMode,
  ) {
    const modes = configuration.modes.includes(mode)
      ? configuration.modes.filter((entry) => entry !== mode)
      : [...configuration.modes, mode];

    await handleConnectorConfigurationUpdate({
      ...configuration,
      modes,
      source: "user",
    });
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await apiClient.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleReassignTask(taskId: string, mode: "ai" | "human") {
    await apiClient.reassignTask(taskId, mode);
    const snapshot = await apiClient.fetchAmbientControlPlane(selectedBoundary);
    applyLocalControlPlaneSnapshot(snapshot);
  }

  async function handleDispatchTask() {
    const task = ambientTasks.find((entry) => entry.id === selectedDispatchTaskId);
    if (!task) return;

    await apiClient.dispatchAmbientTask(task.id, {
      executionTarget: dispatchTarget,
      repoPath: dispatchRepoPath,
      branch: dispatchBranch || undefined,
      title: dispatchTitle || undefined,
      description: dispatchDescription || undefined,
      successCriteria: splitMultiline(dispatchSuccessCriteria),
      relevantFacts: splitMultiline(dispatchRelevantFacts),
      relatedLinks: splitMultiline(dispatchRelatedLinks),
    });
    const [packets, results, refreshedTasks] = await Promise.all([
      apiClient.fetchExecutorPackets(selectedBoundary),
      apiClient.fetchExecutorResults(selectedBoundary),
      apiClient.fetchAmbientControlPlane(selectedBoundary),
    ]);
    setExecutorPackets(packets);
    setExecutorResults(results);
    applyLocalControlPlaneSnapshot(refreshedTasks);
  }

  return (
    <Layout currentView={currentView} onNavigate={setView}>
      <EscalationBanner
        escalations={escalations}
        onDismiss={clearEscalations}
      />
      {currentView === "dashboard" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <Dashboard snapshot={snapshot} tasks={tasks} />
            <button
              type="button"
              className="shrink-0 rounded-full border border-[#93B5E1] bg-transparent px-3 py-1 text-xs font-medium text-[#93B5E1] transition-colors hover:bg-[#E0EDFB] disabled:opacity-50 cursor-pointer"
              disabled={refreshing}
              onClick={() => { void handleRefresh(); }}
            >
              {refreshing ? "更新中..." : "手動更新"}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AgentLogPanel logs={agentLogs} maxDisplay={50} />
            <UsageSummaryPanel usage={usageSummary} />
          </div>
          <AuditLogPanel entries={auditLogEntries} maxDisplay={50} />
          <ConnectorConfigurationPanel
            selectedBoundary={selectedBoundary}
            configurations={connectorConfigurations}
            onToggleEnabled={(configuration) => {
              void handleToggleConnectorEnabled(configuration);
            }}
            onToggleMode={(configuration, mode) => {
              void handleToggleConnectorMode(configuration, mode);
            }}
          />
          <ReadOnlyConnectorPanel
            connectors={readOnlyConnectors}
            selectedBoundary={selectedBoundary}
            ingestingKind={ingestingConnectorKind}
            onIngest={(kind) => {
              void handleIngestReadOnlyConnector(kind);
            }}
          />
        </div>
      )}
      {currentView === "triage" && (
        <div className="space-y-6">
          <AmbientReviewPanel
            approvalQueue={approvalQueue}
            ambiguousQueue={ambiguousQueue}
            onApproveTask={(taskId, boundary) => {
              void handleApproveAmbientTask(taskId, boundary);
            }}
            onRejectTask={(taskId) => {
              void handleRejectAmbientTask(taskId);
            }}
            onHoldTask={(taskId) => {
              void handleHoldAmbientTask(taskId);
            }}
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
            onSelectTask={setSelectedAmbientTaskId}
          />
          {selectedAmbientTaskId && (
            <TaskDetailPanel
              task={(() => {
                const t = ambientTasks.find((t) => t.id === selectedAmbientTaskId);
                if (!t) return null;
                return {
                  id: t.id,
                  boundary: t.boundary,
                  original: { text: t.original.text, title: t.original.title },
                  enrichment: t.enrichment,
                  evidence: t.evidence,
                  state: { kind: t.state.kind },
                };
              })()}
              onClose={() => setSelectedAmbientTaskId("")}
              onReassign={(taskId, mode) => {
                void handleReassignTask(taskId, mode);
              }}
            />
          )}
          <AmbientDispatchPanel
            tasks={ambientTasks}
            selectedTaskId={selectedDispatchTaskId}
            repoPath={dispatchRepoPath}
            branch={dispatchBranch}
            title={dispatchTitle}
            description={dispatchDescription}
            successCriteria={dispatchSuccessCriteria}
            relevantFacts={dispatchRelevantFacts}
            relatedLinks={dispatchRelatedLinks}
            executionTarget={dispatchTarget}
            onSelectTask={setSelectedDispatchTaskId}
            onRepoPathChange={setDispatchRepoPath}
            onBranchChange={setDispatchBranch}
            onTitleChange={setDispatchTitle}
            onDescriptionChange={setDispatchDescription}
            onSuccessCriteriaChange={setDispatchSuccessCriteria}
            onRelevantFactsChange={setDispatchRelevantFacts}
            onRelatedLinksChange={setDispatchRelatedLinks}
            onExecutionTargetChange={setDispatchTarget}
            onDispatch={handleDispatchTask}
          />
          <ExecutorQueuePanel
            packets={executorPackets}
            results={executorResults}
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
          <ShortTermMemoryCreateForm
            boundary={selectedBoundary}
            onSubmit={({ text, kind, tags }) => {
              void (async () => {
                await apiClient.createShortTermMemory({
                  boundary: selectedBoundary,
                  kind,
                  content: text,
                  sourceRefs: tags,
                });
                const entries = await apiClient.fetchShortTermMemoryEntries(selectedBoundary);
                setShortTermMemoryEntries(entries);
              })();
            }}
          />
          <MemoryPromotionPanel
            candidates={promotionCandidates}
            onApprove={async (candidateId) => {
              const candidate = promotionCandidates.find((c) => c.id === candidateId);
              if (!candidate) return;
              await apiClient.promoteMemory({
                entryIds: candidate.entries,
                fact: candidate.suggestedFact,
                kind: candidate.suggestedKind,
              });
              const updated = await apiClient.fetchPromotionCandidates(selectedBoundary);
              setPromotionCandidates(updated);
            }}
            onReject={(candidateId) => {
              setPromotionCandidates(promotionCandidates.filter((c) => c.id !== candidateId));
            }}
          />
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
