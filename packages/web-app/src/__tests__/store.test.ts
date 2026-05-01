import type {
  AmbientTask,
  Boundary,
  LongTermMemoryEntry,
  PromotionCandidate,
  RuntimeSnapshot,
  ShortTermMemoryEntry,
  TaskMarkdown,
  TriageResult,
  UsageSummary,
} from "@airlock/shared";
import { describe, expect, it } from "vitest";
import { useAirlockStore } from "../store.js";

function createTask(overrides: Partial<TaskMarkdown> = {}): TaskMarkdown {
  return {
    id: "task-1",
    source_line: "Fix the bug",
    state: "running",
    mode: "ai",
    repo: "my-repo",
    host: "localhost",
    agent: "claude",
    priority: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    workspace: "/tmp/ws",
    branch: "main",
    blocked_by: [],
    retry_count: 0,
    lease_token: null,
    ...overrides,
  };
}

function createSnapshot(
  overrides: Partial<RuntimeSnapshot> = {},
): RuntimeSnapshot {
  return {
    pollIntervalMs: 5000,
    maxConcurrentAgents: 3,
    running: {},
    claimed: [],
    retryAttempts: {},
    pendingTriage: [],
    awaitingDecision: [],
    tokenTotals: { input: 0, output: 0, total: 0 },
    completed: [],
    codexTotals: {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      secondsRunning: 0,
    },
    codexRateLimits: null,
    timestamp: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function createTriageResult(
  overrides: Partial<TriageResult> = {},
): TriageResult {
  return {
    entry: {
      description: "Deploy staging",
      raw: "Deploy staging @ai",
    },
    suggestion: "ai",
    confidence: "high",
    reason: "Simple task",
    ...overrides,
  };
}

function createAmbientTask(overrides: Partial<AmbientTask> = {}): AmbientTask {
  return {
    id: "ambient-task-1",
    kind: "coding",
    boundary: "work",
    source: {
      kind: "todo_text",
      sourceId: "todo:1",
      capturedAt: "2026-01-01T00:00:00Z",
    },
    original: {
      text: "Review reply context",
      title: "Reply context",
    },
    state: {
      kind: "enriched",
      approvalStatus: "needs_review",
    },
    enrichment: {
      summary: "Check the thread and draft a reply",
      goal: "Prepare a response draft",
      nextActions: ["Check context"],
      relatedLinks: [],
      confidence: 0.8,
    },
    evidence: [],
    memoryRefs: {
      shortTerm: [],
      longTerm: [],
    },
    dispatch: {
      preferredExecution: "none",
    },
    audit: {
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    ...overrides,
  };
}

function createShortTermMemoryEntry(
  overrides: Partial<ShortTermMemoryEntry> = {},
): ShortTermMemoryEntry {
  return {
    id: "stm-1",
    boundary: "work",
    kind: "task_context",
    content: "Recent reply context",
    sourceRefs: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    expiresAt: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function createLongTermMemoryEntry(
  overrides: Partial<LongTermMemoryEntry> = {},
): LongTermMemoryEntry {
  return {
    id: "ltm-1",
    boundary: "private",
    kind: "project_fact",
    fact: "Personal repo uses pnpm",
    sourceRefs: [],
    observedCount: 1,
    promotedFrom: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function createPromotionCandidate(
  overrides: Partial<PromotionCandidate> = {},
): PromotionCandidate {
  return {
    id: "pc-1",
    boundary: "work",
    entries: ["stm-1"],
    suggestedFact: "Uses pnpm for package management",
    suggestedKind: "project_fact",
    confidence: 0.85,
    status: "pending",
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function createAgentLog(
  overrides: Partial<{
    taskId: string;
    sessionId: string;
    message: string;
    timestamp: string;
  }> = {},
) {
  return {
    taskId: "task-1",
    sessionId: "session-1",
    message: "Processing...",
    timestamp: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function createUsageSummary(
  overrides: Partial<UsageSummary> = {},
): UsageSummary {
  return {
    updatedAt: Date.now(),
    providers: [
      {
        provider: "openai",
        displayName: "OpenAI",
        windows: [{ label: "daily", usedPercent: 25 }],
      },
    ],
    ...overrides,
  };
}

function resetStore() {
  useAirlockStore.setState({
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
    selectedAmbientTaskId: "",
    promotionCandidates: [],
    agentLogs: [],
    usageSummary: null,
  });
}

describe("AirlockStore", () => {
  it("has correct initial ambient-aware state", () => {
    resetStore();
    const state = useAirlockStore.getState();
    expect(state.tasks).toEqual([]);
    expect(state.ambientTasks).toEqual([]);
    expect(state.snapshot).toBeNull();
    expect(state.triageQueue).toEqual([]);
    expect(state.wsConnected).toBe(false);
    expect(state.currentView).toBe("dashboard");
    expect(state.selectedBoundary).toBe("work");
    expect(state.selectedMemoryTier).toBe("short_term");
    expect(state.approvalQueue).toEqual([]);
    expect(state.ambiguousQueue).toEqual([]);
    expect(state.executorPackets).toEqual([]);
    expect(state.executorResults).toEqual([]);
  });

  it("setTasks updates legacy task state", () => {
    resetStore();
    const tasks = [createTask({ id: "t1" }), createTask({ id: "t2" })];
    useAirlockStore.getState().setTasks(tasks);
    expect(useAirlockStore.getState().tasks).toEqual(tasks);
  });

  it("setAmbientTasks updates ambient tasks", () => {
    resetStore();
    const tasks = [
      createAmbientTask({ id: "a1" }),
      createAmbientTask({ id: "a2", boundary: "private" }),
    ];
    useAirlockStore.getState().setAmbientTasks(tasks);
    expect(useAirlockStore.getState().ambientTasks).toEqual(tasks);
  });

  it("upsertAmbientTask appends and replaces ambient tasks", () => {
    resetStore();
    const first = createAmbientTask({ id: "ambient-1" });
    const updated = createAmbientTask({
      id: "ambient-1",
      boundary: "private",
      original: {
        text: "Updated task",
        title: "Updated title",
      },
    });

    useAirlockStore.getState().upsertAmbientTask(first);
    expect(useAirlockStore.getState().ambientTasks).toEqual([first]);

    useAirlockStore.getState().upsertAmbientTask(updated);
    expect(useAirlockStore.getState().ambientTasks).toEqual([updated]);
  });

  it("setSnapshot updates snapshot", () => {
    resetStore();
    const snapshot = createSnapshot();
    useAirlockStore.getState().setSnapshot(snapshot);
    expect(useAirlockStore.getState().snapshot).toEqual(snapshot);
  });

  it("addTriageItem adds to queue", () => {
    resetStore();
    const item = createTriageResult();
    useAirlockStore.getState().addTriageItem(item);
    expect(useAirlockStore.getState().triageQueue).toHaveLength(1);
    expect(useAirlockStore.getState().triageQueue[0]).toEqual(item);
  });

  it("removeTriageItem removes from queue by description", () => {
    resetStore();
    const item1 = createTriageResult({
      entry: { description: "Task A", raw: "Task A" },
    });
    const item2 = createTriageResult({
      entry: { description: "Task B", raw: "Task B" },
    });
    useAirlockStore.setState({ triageQueue: [item1, item2] });
    useAirlockStore.getState().removeTriageItem("Task A");
    expect(useAirlockStore.getState().triageQueue).toHaveLength(1);
    expect(useAirlockStore.getState().triageQueue[0].entry.description).toBe(
      "Task B",
    );
  });

  it("setView updates current view", () => {
    resetStore();
    useAirlockStore.getState().setView("triage");
    expect(useAirlockStore.getState().currentView).toBe("triage");
  });

  it("setWsConnected updates connection status", () => {
    resetStore();
    useAirlockStore.getState().setWsConnected(true);
    expect(useAirlockStore.getState().wsConnected).toBe(true);
    useAirlockStore.getState().setWsConnected(false);
    expect(useAirlockStore.getState().wsConnected).toBe(false);
  });

  it("tracks selected boundary and memory tier", () => {
    resetStore();
    useAirlockStore.getState().setSelectedBoundary("private");
    useAirlockStore.getState().setSelectedMemoryTier("long_term");
    expect(useAirlockStore.getState().selectedBoundary).toBe("private");
    expect(useAirlockStore.getState().selectedMemoryTier).toBe("long_term");
  });

  it("stores short-term and long-term memory independently", () => {
    resetStore();
    const shortTerm = [createShortTermMemoryEntry()];
    const longTerm = [createLongTermMemoryEntry()];

    useAirlockStore.getState().setShortTermMemoryEntries(shortTerm);
    useAirlockStore.getState().setLongTermMemoryEntries(longTerm);

    expect(useAirlockStore.getState().shortTermMemoryEntries).toEqual(
      shortTerm,
    );
    expect(useAirlockStore.getState().longTermMemoryEntries).toEqual(
      longTerm,
    );
  });

  it("stores approval and ambiguous queues separately", () => {
    resetStore();
    const approvalQueue = [createAmbientTask({ id: "approval-1" })];
    const ambiguousQueue = [
      createAmbientTask({
        id: "ambiguous-1",
        boundary: "ambiguous" as Boundary,
      }),
    ];

    useAirlockStore.getState().setApprovalQueue(approvalQueue);
    useAirlockStore.getState().setAmbiguousQueue(ambiguousQueue);

    expect(useAirlockStore.getState().approvalQueue).toEqual(approvalQueue);
    expect(useAirlockStore.getState().ambiguousQueue).toEqual(ambiguousQueue);
  });

  it("initial state has empty selectedAmbientTaskId", () => {
    resetStore();
    expect(useAirlockStore.getState().selectedAmbientTaskId).toBe("");
  });

  it("setSelectedAmbientTaskId updates the value", () => {
    resetStore();
    useAirlockStore.getState().setSelectedAmbientTaskId("ambient-42");
    expect(useAirlockStore.getState().selectedAmbientTaskId).toBe("ambient-42");
  });

  it("initial state has empty promotionCandidates", () => {
    resetStore();
    expect(useAirlockStore.getState().promotionCandidates).toEqual([]);
  });

  it("setPromotionCandidates replaces the array", () => {
    resetStore();
    const candidates: PromotionCandidate[] = [
      createPromotionCandidate({ id: "pc-1" }),
      createPromotionCandidate({ id: "pc-2", boundary: "private" }),
    ];
    useAirlockStore.getState().setPromotionCandidates(candidates);
    expect(useAirlockStore.getState().promotionCandidates).toEqual(candidates);

    const replaced: PromotionCandidate[] = [
      createPromotionCandidate({ id: "pc-3" }),
    ];
    useAirlockStore.getState().setPromotionCandidates(replaced);
    expect(useAirlockStore.getState().promotionCandidates).toEqual(replaced);
  });

  it("addAgentLog appends to the array", () => {
    resetStore();
    const log1 = createAgentLog({ taskId: "t1", message: "started" });
    const log2 = createAgentLog({ taskId: "t2", message: "finished" });

    useAirlockStore.getState().addAgentLog(log1);
    expect(useAirlockStore.getState().agentLogs).toEqual([log1]);

    useAirlockStore.getState().addAgentLog(log2);
    expect(useAirlockStore.getState().agentLogs).toEqual([log1, log2]);
  });

  it("addAgentLog caps at 500 entries, dropping oldest", () => {
    resetStore();
    const logs = Array.from({ length: 500 }, (_, i) =>
      createAgentLog({ taskId: `t-${i}`, message: `msg-${i}` }),
    );
    useAirlockStore.setState({ agentLogs: logs });
    expect(useAirlockStore.getState().agentLogs).toHaveLength(500);

    const overflow = createAgentLog({ taskId: "t-overflow", message: "new" });
    useAirlockStore.getState().addAgentLog(overflow);

    const result = useAirlockStore.getState().agentLogs;
    expect(result).toHaveLength(500);
    expect(result[0].taskId).toBe("t-1");
    expect(result[499].taskId).toBe("t-overflow");
  });

  it("setUsageSummary sets the value", () => {
    resetStore();
    const usage: UsageSummary = createUsageSummary();
    useAirlockStore.getState().setUsageSummary(usage);
    expect(useAirlockStore.getState().usageSummary).toEqual(usage);
  });

  it("setUsageSummary from null to a value", () => {
    resetStore();
    expect(useAirlockStore.getState().usageSummary).toBeNull();

    const usage: UsageSummary = createUsageSummary({
      providers: [
        {
          provider: "anthropic",
          displayName: "Anthropic",
          windows: [{ label: "daily", usedPercent: 50 }],
        },
      ],
    });
    useAirlockStore.getState().setUsageSummary(usage);
    expect(useAirlockStore.getState().usageSummary).toEqual(usage);
    expect(useAirlockStore.getState().usageSummary?.providers).toHaveLength(1);
    expect(
      useAirlockStore.getState().usageSummary?.providers[0].provider,
    ).toBe("anthropic");
  });
});
