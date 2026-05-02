import type {
  AmbientControlPlaneSnapshot,
  AmbientTaskKind,
  Boundary,
  ConnectorCapabilityMode,
  ConnectorConfiguration,
  ExecutionTarget,
  ExecutorKind,
  Run,
} from "@airlock/shared";
import { sanitizeConnectorConfiguration } from "@airlock/shared";
import {
  AgentLogPanel,
  AmbientCaptureForm,
  AmbientDispatchPanel,
  AmbientMemoryViewer,
  AmbientReviewPanel,
  AmbientTaskList,
  AuditLogPanel,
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
} from "@airlock/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import "./app.css";
import { type AmbientLink, apiClient } from "./api-client.js";
import { useAirlockStore } from "./store.js";
import { createWsClient } from "./ws-client.js";

interface AirlockBridge {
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

function getAirlockBridge(): AirlockBridge | null {
  const browserGlobal = globalThis as typeof globalThis & {
    airlockBridge?: AirlockBridge;
  };
  return browserGlobal.airlockBridge ?? null;
}

function getWsUrl(): string {
  const browserConfig = globalThis as typeof globalThis & {
    __AIRLOCK_CONFIG__?: { serverUrl?: string };
  };

  if (
    typeof window !== "undefined" &&
    browserConfig.__AIRLOCK_CONFIG__ != null
  ) {
    const cfg = browserConfig.__AIRLOCK_CONFIG__;
    if (cfg.serverUrl) {
      return `${cfg.serverUrl.replace(/^http/, "ws")}/ws`;
    }
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/ws`;
}

export function App() {
  const currentView = useAirlockStore((s) => s.currentView);
  const setView = useAirlockStore((s) => s.setView);
  const snapshot = useAirlockStore((s) => s.snapshot);
  const tasks = useAirlockStore((s) => s.tasks);
  const ambientTasks = useAirlockStore((s) => s.ambientTasks);
  const connectorConfigurations = useAirlockStore(
    (s) => s.connectorConfigurations,
  );
  const executorPackets = useAirlockStore((s) => s.executorPackets);
  const executorResults = useAirlockStore((s) => s.executorResults);
  const ambientRuns = useAirlockStore((s) => s.ambientRuns);
  const triageQueue = useAirlockStore((s) => s.triageQueue);
  const removeTriageItem = useAirlockStore((s) => s.removeTriageItem);
  const subAgents = useAirlockStore((s) => s.subAgents);
  const setSubAgents = useAirlockStore((s) => s.setSubAgents);
  const memoryEntries = useAirlockStore((s) => s.memoryEntries);
  const setMemoryEntries = useAirlockStore((s) => s.setMemoryEntries);
  const selectedBoundary = useAirlockStore((s) => s.selectedBoundary);
  const setSelectedBoundary = useAirlockStore((s) => s.setSelectedBoundary);
  const selectedMemoryTier = useAirlockStore((s) => s.selectedMemoryTier);
  const setSelectedMemoryTier = useAirlockStore((s) => s.setSelectedMemoryTier);
  const shortTermMemoryEntries = useAirlockStore(
    (s) => s.shortTermMemoryEntries,
  );
  const longTermMemoryEntries = useAirlockStore((s) => s.longTermMemoryEntries);
  const setAmbientTasks = useAirlockStore((s) => s.setAmbientTasks);
  const setConnectorConfigurations = useAirlockStore(
    (s) => s.setConnectorConfigurations,
  );
  const setExecutorPackets = useAirlockStore((s) => s.setExecutorPackets);
  const setExecutorResults = useAirlockStore((s) => s.setExecutorResults);
  const setAmbientRuns = useAirlockStore((s) => s.setAmbientRuns);
  const setShortTermMemoryEntries = useAirlockStore(
    (s) => s.setShortTermMemoryEntries,
  );
  const setLongTermMemoryEntries = useAirlockStore(
    (s) => s.setLongTermMemoryEntries,
  );
  const approvalQueue = useAirlockStore((s) => s.approvalQueue);
  const ambiguousQueue = useAirlockStore((s) => s.ambiguousQueue);
  const setApprovalQueue = useAirlockStore((s) => s.setApprovalQueue);
  const setAmbiguousQueue = useAirlockStore((s) => s.setAmbiguousQueue);
  const selectedAmbientTaskId = useAirlockStore((s) => s.selectedAmbientTaskId);
  const setSelectedAmbientTaskId = useAirlockStore(
    (s) => s.setSelectedAmbientTaskId,
  );
  const selectedRunId = useAirlockStore((s) => s.selectedRunId);
  const setSelectedRunId = useAirlockStore((s) => s.setSelectedRunId);
  const promotionCandidates = useAirlockStore((s) => s.promotionCandidates);
  const setPromotionCandidates = useAirlockStore(
    (s) => s.setPromotionCandidates,
  );
  const agentLogs = useAirlockStore((s) => s.agentLogs);
  const auditLogEntries = useAirlockStore((s) => s.auditLogEntries);
  const setAuditLogEntries = useAirlockStore((s) => s.setAuditLogEntries);
  const escalations = useAirlockStore((s) => s.escalations);
  const clearEscalations = useAirlockStore((s) => s.clearEscalations);
  const usageSummary = useAirlockStore((s) => s.usageSummary);
  const setSnapshot = useAirlockStore((s) => s.setSnapshot);
  const setTasks = useAirlockStore((s) => s.setTasks);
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
  const [mobileCaptureText, setMobileCaptureText] = useState("");
  const [mobileTaskKind, setMobileTaskKind] =
    useState<AmbientTaskKind>("coding");
  const [mobileResumePrompt, setMobileResumePrompt] = useState("");
  const [mobileExecutorKind, setMobileExecutorKind] =
    useState<ExecutorKind>("ssh-pc");
  const [mobileLinks, setMobileLinks] = useState<AmbientLink[]>([]);

  function splitMultiline(value: string): string[] {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  const applyLocalControlPlaneSnapshot = useCallback(
    (snapshot: AmbientControlPlaneSnapshot) => {
      setSelectedBoundary(snapshot.selectedBoundary);
      setAmbientTasks(snapshot.ambientTasks);
      setConnectorConfigurations(snapshot.connectorConfigurations);
      setShortTermMemoryEntries(snapshot.shortTermMemoryEntries);
      setLongTermMemoryEntries(snapshot.longTermMemoryEntries);
      setApprovalQueue(snapshot.approvalQueue);
      setAmbiguousQueue(snapshot.ambiguousQueue);
    },
    [
      setAmbientTasks,
      setApprovalQueue,
      setAmbiguousQueue,
      setConnectorConfigurations,
      setLongTermMemoryEntries,
      setSelectedBoundary,
      setShortTermMemoryEntries,
    ],
  );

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

    const store = useAirlockStore.getState();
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
    const airlockBridge = getAirlockBridge();
    if (!airlockBridge?.getLocalControlPlaneState) {
      return;
    }

    airlockBridge
      .getLocalControlPlaneState()
      .then((snapshot) => {
        if (snapshot) {
          applyLocalControlPlaneSnapshot(snapshot);
        }
      })
      .catch(() => {});

    airlockBridge.onLocalControlPlaneState?.((snapshot) => {
      applyLocalControlPlaneSnapshot(snapshot);
    });
  }, [applyLocalControlPlaneSnapshot]);

  useEffect(() => {
    const airlockBridge = getAirlockBridge();
    if (airlockBridge?.getLocalControlPlaneState) {
      return;
    }

    if (currentView === "tasks") {
      apiClient
        .fetchAmbientControlPlane(selectedBoundary)
        .then(applyLocalControlPlaneSnapshot)
        .catch(() => {});
    }
  }, [applyLocalControlPlaneSnapshot, currentView, selectedBoundary]);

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
  }, [currentView, selectedBoundary, setExecutorPackets, setExecutorResults]);

  useEffect(() => {
    if (currentView !== "mobile") return;
    apiClient
      .fetchAmbientControlPlane(selectedBoundary)
      .then(applyLocalControlPlaneSnapshot)
      .catch(() => {});
    apiClient
      .fetchAmbientRuns(selectedBoundary)
      .then(setAmbientRuns)
      .catch(() => {});
  }, [
    applyLocalControlPlaneSnapshot,
    currentView,
    selectedBoundary,
    setAmbientRuns,
  ]);

  useEffect(() => {
    if (ambientRuns.length === 0) {
      setSelectedRunId("");
      return;
    }
    if (!ambientRuns.some((run) => run.runId === selectedRunId)) {
      setSelectedRunId(ambientRuns[0]?.runId ?? "");
    }
  }, [ambientRuns, selectedRunId, setSelectedRunId]);

  useEffect(() => {
    if (!selectedAmbientTaskId || currentView !== "mobile") {
      setMobileLinks([]);
      return;
    }
    apiClient
      .fetchAmbientTaskLinks(selectedAmbientTaskId)
      .then(setMobileLinks)
      .catch(() => setMobileLinks([]));
  }, [currentView, selectedAmbientTaskId]);

  useEffect(() => {
    const airlockBridge = getAirlockBridge();
    if (airlockBridge?.getLocalControlPlaneState) {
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
    const airlockBridge = getAirlockBridge();
    if (!airlockBridge?.getLocalControlPlaneState) {
      apiClient
        .fetchAmbientControlPlane(selectedBoundary)
        .then(applyLocalControlPlaneSnapshot)
        .catch(() => {});
    }
  }, [
    applyLocalControlPlaneSnapshot,
    currentView,
    selectedBoundary,
    setAuditLogEntries,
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

  async function refreshAmbientTasks(boundary: Boundary) {
    const snapshot = await apiClient.fetchAmbientControlPlane(boundary);
    applyLocalControlPlaneSnapshot(snapshot);
  }

  async function handleApproveAmbientTask(
    taskId: string,
    boundary?: "work" | "private",
  ) {
    await apiClient.approveAmbientTask(taskId, boundary ? { boundary } : {});
    await refreshAmbientTasks(boundary ?? selectedBoundary);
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
    const airlockBridge = getAirlockBridge();
    if (airlockBridge?.setLocalControlPlaneBoundary) {
      const snapshot =
        await airlockBridge.setLocalControlPlaneBoundary(boundary);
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

  async function handleQuickCapture(
    input: string,
    boundary: Boundary,
    kind: AmbientTaskKind = "coding",
  ) {
    const airlockBridge = getAirlockBridge();
    if (!airlockBridge?.ingestTextCapture || kind !== "coding") {
      await apiClient.ingestAmbientTasks({ input, boundary, kind });
      const snapshot =
        await apiClient.fetchAmbientControlPlane(selectedBoundary);
      applyLocalControlPlaneSnapshot(snapshot);
      return;
    }

    const snapshot = await airlockBridge.ingestTextCapture(input, boundary);
    if (snapshot) {
      applyLocalControlPlaneSnapshot(snapshot);
    }
  }

  async function handleConnectorConfigurationUpdate(
    configuration: ConnectorConfiguration,
  ) {
    const sanitized = sanitizeConnectorConfiguration(configuration);
    const airlockBridge = getAirlockBridge();
    if (airlockBridge?.upsertConnectorConfiguration) {
      const snapshot =
        await airlockBridge.upsertConnectorConfiguration(sanitized);
      if (snapshot) {
        applyLocalControlPlaneSnapshot(snapshot);
        return;
      }
    }

    apiClient
      .upsertConnectorConfiguration(sanitized)
      .then((configuration) => {
        useAirlockStore.getState().upsertConnectorConfiguration(configuration);
      })
      .catch(() => {
        useAirlockStore.getState().upsertConnectorConfiguration(sanitized);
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
    const task = ambientTasks.find(
      (entry) => entry.id === selectedDispatchTaskId,
    );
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

  async function refreshMobileData() {
    const [controlPlane, runs] = await Promise.all([
      apiClient.fetchAmbientControlPlane(selectedBoundary),
      apiClient.fetchAmbientRuns(selectedBoundary),
    ]);
    applyLocalControlPlaneSnapshot(controlPlane);
    setAmbientRuns(runs);
  }

  async function handleMobileCapture() {
    const input = mobileCaptureText.trim();
    if (!input) return;
    await handleQuickCapture(input, selectedBoundary, mobileTaskKind);
    setMobileCaptureText("");
    await refreshMobileData();
  }

  async function handleMobileStopRun(run: Run) {
    if (!confirmMobileAction("Stop this run?")) return;
    await apiClient.stopAmbientRun(run.runId, {
      boundary: selectedBoundary,
      reason: "Stopped from mobile view",
    });
    await refreshMobileData();
  }

  async function handleMobileResumeRun(run: Run) {
    const prompt = mobileResumePrompt.trim();
    if (!prompt) return;
    if (!confirmMobileAction("Resume this run?")) return;
    await apiClient.resumeAmbientRun(run.runId, {
      boundary: selectedBoundary,
      prompt,
    });
    setMobileResumePrompt("");
    await refreshMobileData();
  }

  async function handleMobileChangeExecutor(run: Run) {
    if (!confirmMobileAction(`Change executor to ${mobileExecutorKind}?`)) {
      return;
    }
    await apiClient.changeAmbientRunExecutor(run.runId, {
      boundary: selectedBoundary,
      executorKind: mobileExecutorKind,
    });
    await refreshMobileData();
  }

  async function handleMobileAcknowledgeBlocker(run: Run) {
    if (!confirmMobileAction("Acknowledge this blocker and close the run?")) {
      return;
    }
    await apiClient.acknowledgeRunBlocker(run.runId, {
      boundary: selectedBoundary,
      reason: "Blocker reviewed from mobile view",
    });
    await refreshMobileData();
  }

  function confirmMobileAction(message: string): boolean {
    if (typeof window === "undefined") return true;
    return window.confirm(message);
  }

  const selectedRun = ambientRuns.find((run) => run.runId === selectedRunId);
  const selectedRunTask = selectedRun
    ? ambientTasks.find((task) => task.id === selectedRun.taskId)
    : undefined;
  const reviewCount = approvalQueue.length + ambiguousQueue.length;
  const executableTaskCount = ambientTasks.filter(
    (task) => task.boundary !== "ambiguous",
  ).length;
  const selectedDispatchTask = ambientTasks.find(
    (task) => task.id === selectedDispatchTaskId,
  );
  const tasksPrimaryAction =
    reviewCount > 0
      ? "review"
      : executableTaskCount > 0
        ? "dispatch"
        : "capture";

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
              onClick={() => {
                void handleRefresh();
              }}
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
          <TaskFlowGuide
            activeStep={tasksPrimaryAction}
            reviewCount={reviewCount}
            executableTaskCount={executableTaskCount}
            selectedTaskBoundary={selectedDispatchTask?.boundary}
            repoPath={dispatchRepoPath}
            onOpenReview={() => setView("triage")}
          />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(360px,1.05fr)]">
            <div className="space-y-6">
              <AmbientCaptureForm
                defaultBoundary={selectedBoundary}
                enabled
                onSubmit={handleQuickCapture}
              />
              <AmbientTaskList
                tasks={ambientTasks}
                selectedBoundary={selectedBoundary}
                selectedTaskId={selectedAmbientTaskId || selectedDispatchTaskId}
                onBoundaryChange={(boundary) => {
                  void handleBoundaryChange(boundary);
                }}
                onSelectTask={(taskId) => {
                  setSelectedAmbientTaskId(taskId);
                  setSelectedDispatchTaskId(taskId);
                }}
              />
              {selectedAmbientTaskId && (
                <TaskDetailPanel
                  task={(() => {
                    const t = ambientTasks.find(
                      (t) => t.id === selectedAmbientTaskId,
                    );
                    if (!t) return null;
                    return {
                      id: t.id,
                      boundary: t.boundary,
                      original: {
                        text: t.original.text,
                        title: t.original.title,
                      },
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
            </div>
            <div className="space-y-6">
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
            </div>
          </div>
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
      {currentView === "mobile" && (
        <div className="space-y-4 pb-20">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#374151]">
                Mobile Control
              </h2>
              <select
                className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-sm"
                value={selectedBoundary}
                onChange={(event) => {
                  void handleBoundaryChange(event.target.value as Boundary);
                }}
              >
                <option value="work">Work</option>
                <option value="private">Private</option>
                <option value="ambiguous">Ambiguous</option>
              </select>
            </div>
            <textarea
              className="min-h-24 w-full rounded-md border border-[#E5E7EB] px-3 py-2 text-sm"
              placeholder="New task"
              value={mobileCaptureText}
              onChange={(event) => setMobileCaptureText(event.target.value)}
            />
            <select
              className="w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-sm"
              value={mobileTaskKind}
              onChange={(event) =>
                setMobileTaskKind(event.target.value as AmbientTaskKind)
              }
            >
              <option value="coding">Coding</option>
              <option value="harness">Harness</option>
            </select>
            <button
              type="button"
              className="w-full rounded-md bg-[#93B5E1] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              disabled={!mobileCaptureText.trim()}
              onClick={() => {
                void handleMobileCapture();
              }}
            >
              Add Task
            </button>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-[#374151]">Tasks</h3>
            <div className="space-y-2">
              {ambientTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                    selectedAmbientTaskId === task.id
                      ? "border-[#93B5E1] bg-[#F0F6FF]"
                      : "border-[#E5E7EB] bg-white"
                  }`}
                  onClick={() => setSelectedAmbientTaskId(task.id)}
                >
                  <div className="font-medium text-[#374151]">
                    {task.original.title ?? task.original.text}
                  </div>
                  <div className="mt-1 text-xs text-[#6B7280]">
                    {task.kind} · {task.state.kind} ·{" "}
                    {task.state.approvalStatus}
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-[#374151]">Runs</h3>
            <div className="space-y-2">
              {ambientRuns.map((run) => (
                <button
                  key={run.runId}
                  type="button"
                  className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                    selectedRunId === run.runId
                      ? "border-[#93B5E1] bg-[#F0F6FF]"
                      : "border-[#E5E7EB] bg-white"
                  }`}
                  onClick={() => {
                    setSelectedRunId(run.runId);
                    setMobileExecutorKind(run.executorKind ?? "ssh-pc");
                  }}
                >
                  <div className="font-medium text-[#374151]">{run.runId}</div>
                  <div className="mt-1 text-xs text-[#6B7280]">
                    {run.state} · {run.executorKind ?? "executor unset"}
                    {ambientTasks.find((task) => task.id === run.taskId)
                      ?.kind === "harness"
                      ? " · Harness"
                      : ""}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {selectedRun && (
            <section className="space-y-3 rounded-md border border-[#E5E7EB] bg-white p-3">
              <div>
                <h3 className="text-sm font-semibold text-[#374151]">
                  Run Detail
                </h3>
                {selectedRunTask?.kind === "harness" && (
                  <p className="mt-1 text-xs font-medium text-[#9A5C00]">
                    Harness · review required
                  </p>
                )}
                <p className="mt-1 break-all text-xs text-[#6B7280]">
                  {selectedRun.taskId}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>State: {selectedRun.state}</div>
                <div>Updated: {selectedRun.updatedAt}</div>
                <div className="col-span-2">
                  Blocker: {selectedRun.lastFailureReason ?? "none"}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="rounded-md border border-[#F4A4A4] px-3 py-2 text-sm text-[#B45353]"
                  onClick={() => {
                    void handleMobileStopRun(selectedRun);
                  }}
                >
                  Stop
                </button>
                <button
                  type="button"
                  className="rounded-md border border-[#A8D5BA] px-3 py-2 text-sm text-[#2F7D4B]"
                  disabled={!mobileResumePrompt.trim()}
                  onClick={() => {
                    void handleMobileResumeRun(selectedRun);
                  }}
                >
                  Resume
                </button>
              </div>
              <textarea
                className="min-h-20 w-full rounded-md border border-[#E5E7EB] px-3 py-2 text-sm"
                placeholder="Resume prompt"
                value={mobileResumePrompt}
                onChange={(event) => setMobileResumePrompt(event.target.value)}
              />
              <div className="flex gap-2">
                <select
                  className="min-w-0 flex-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-2 text-sm"
                  value={mobileExecutorKind}
                  onChange={(event) =>
                    setMobileExecutorKind(event.target.value as ExecutorKind)
                  }
                >
                  <option value="ssh-pc">ssh-pc</option>
                  <option value="local-process">local-process</option>
                  <option value="local-tmux">local-tmux</option>
                  <option value="exe-dev">exe-dev</option>
                  <option value="sprites">sprites</option>
                </select>
                <button
                  type="button"
                  className="rounded-md border border-[#93B5E1] px-3 py-2 text-sm text-[#4B7DB8]"
                  onClick={() => {
                    void handleMobileChangeExecutor(selectedRun);
                  }}
                >
                  Change
                </button>
              </div>
              {selectedRun.state === "blocked" && (
                <button
                  type="button"
                  className="w-full rounded-md border border-[#FFD6A5] px-3 py-2 text-sm text-[#9A5C00]"
                  onClick={() => {
                    void handleMobileAcknowledgeBlocker(selectedRun);
                  }}
                >
                  Acknowledge Blocker
                </button>
              )}
            </section>
          )}

          {mobileLinks.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-[#374151]">Links</h3>
              <div className="space-y-2">
                {mobileLinks.map((link) => (
                  <a
                    key={`${link.kind}:${link.url}`}
                    className="block rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#4B7DB8]"
                    href={link.url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {link.label} · {link.kind}
                  </a>
                ))}
              </div>
            </section>
          )}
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
                const entries =
                  await apiClient.fetchShortTermMemoryEntries(selectedBoundary);
                setShortTermMemoryEntries(entries);
              })();
            }}
          />
          <MemoryPromotionPanel
            candidates={promotionCandidates}
            onApprove={async (candidateId) => {
              const candidate = promotionCandidates.find(
                (c) => c.id === candidateId,
              );
              if (!candidate) return;
              await apiClient.promoteMemory({
                entryIds: candidate.entries,
                fact: candidate.suggestedFact,
                kind: candidate.suggestedKind,
              });
              const updated =
                await apiClient.fetchPromotionCandidates(selectedBoundary);
              setPromotionCandidates(updated);
            }}
            onReject={async (candidateId) => {
              await apiClient.rejectPromotionCandidate(candidateId);
              const updated =
                await apiClient.fetchPromotionCandidates(selectedBoundary);
              setPromotionCandidates(updated);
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

function TaskFlowGuide({
  activeStep,
  reviewCount,
  executableTaskCount,
  selectedTaskBoundary,
  repoPath,
  onOpenReview,
}: {
  activeStep: "capture" | "review" | "dispatch";
  reviewCount: number;
  executableTaskCount: number;
  selectedTaskBoundary?: Boundary;
  repoPath: string;
  onOpenReview: () => void;
}) {
  const dispatchBlocked =
    selectedTaskBoundary === "ambiguous" || repoPath.trim().length === 0;
  const steps = [
    {
      id: "capture" as const,
      label: "1. 依頼を書く",
      detail: "Work / Private を選ぶと実行候補になります",
      value: `${executableTaskCount} executable`,
    },
    {
      id: "review" as const,
      label: "2. 境界を確認",
      detail: "Ambiguous はここで止まります",
      value: `${reviewCount} waiting`,
    },
    {
      id: "dispatch" as const,
      label: "3. 実行へ送る",
      detail: dispatchBlocked
        ? "repo path と境界が揃うと送れます"
        : "実行キューへ送信できます",
      value: dispatchBlocked ? "not ready" : "ready",
    },
  ];

  return (
    <section className="rounded-2xl border border-[#E5E7EB] bg-[#FAFBFC] p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#374151]">AI依頼の流れ</h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            迷ったら左から順に確認してください
          </p>
        </div>
        {reviewCount > 0 ? (
          <button
            type="button"
            className="rounded-full border border-[#FFD6A5] bg-[#FFF8EE] px-3 py-1 text-xs font-medium text-[#9A5C00] transition-colors hover:bg-[#FFEFD8]"
            onClick={onOpenReview}
          >
            Reviewへ移動
          </button>
        ) : null}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {steps.map((step) => {
          const isActive = activeStep === step.id;
          return (
            <div
              key={step.id}
              className={`rounded-xl border p-3 ${
                isActive
                  ? "border-[#93B5E1] bg-white shadow-[0_1px_8px_rgba(147,181,225,0.24)]"
                  : "border-[#E5E7EB] bg-white/70"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-[#374151]">
                  {step.label}
                </p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    isActive
                      ? "bg-[#F0F6FF] text-[#4B7DB8]"
                      : "bg-[#F5F5F5] text-[#9CA3AF]"
                  }`}
                >
                  {step.value}
                </span>
              </div>
              <p className="mt-2 text-xs text-[#9CA3AF]">{step.detail}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
