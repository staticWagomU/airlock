import type { PromotionCandidate } from "@airlock/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ApiDeps, createApp } from "../api.js";
import type { Orchestrator } from "../orchestrator.js";
import type { TaskMarkdownManager } from "../task-markdown-manager.js";

function createBaseDeps(): ApiDeps {
  return {
    orchestrator: {
      getSnapshot: vi.fn().mockReturnValue({
        pollIntervalMs: 5000,
        maxConcurrentAgents: 10,
        running: {},
        claimed: [],
        retryAttempts: {},
        pendingTriage: [],
        awaitingDecision: [],
        tokenTotals: { input: 0, output: 0, total: 0 },
        timestamp: "2026-01-01T00:00:00.000Z",
        completed: [],
        codexTotals: {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          secondsRunning: 0,
        },
        codexRateLimits: null,
      }),
      handleTriageDecision: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
    } as unknown as Orchestrator,
    taskManager: {
      listTasks: vi.fn().mockResolvedValue([]),
      createTaskFromTaskPacket: vi.fn(),
    } as unknown as TaskMarkdownManager,
    tasksDir: "/tmp/tasks",
    agentRunnerType: "mock",
  };
}

function makePendingCandidate(
  overrides?: Partial<PromotionCandidate>,
): PromotionCandidate {
  return {
    id: "pc-1",
    boundary: "work",
    entries: ["stm-1"],
    suggestedFact: "this is a pattern",
    suggestedKind: "rule_fact",
    confidence: 0.8,
    status: "pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("GET /api/v1/ambient/memory/promotion-candidates", () => {
  let deps: ApiDeps;

  beforeEach(() => {
    deps = createBaseDeps();
  });

  it("should return 404 when ambientStore is not configured", async () => {
    const app = createApp(deps);
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=work",
    );

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("AmbientStore not configured");
  });

  it("should return empty array when no promotion candidates exist", async () => {
    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockReturnValue([]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=work",
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.candidates).toEqual([]);
    expect(ambientStore.listPromotionCandidates).toHaveBeenCalledWith("work");
  });

  it("should return only pending candidates (filters out approved/rejected)", async () => {
    const pending = makePendingCandidate({
      id: "pc-pending",
      status: "pending",
    });
    const approved = makePendingCandidate({
      id: "pc-approved",
      status: "approved",
    });
    const rejected = makePendingCandidate({
      id: "pc-rejected",
      status: "rejected",
    });

    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi
        .fn()
        .mockReturnValue([pending, approved, rejected]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=work",
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.candidates).toHaveLength(1);
    expect(body.candidates[0].id).toBe("pc-pending");
    expect(body.candidates[0].status).toBe("pending");
  });

  it("should filter by boundary query parameter", async () => {
    const workCandidate = makePendingCandidate({
      id: "pc-work",
      boundary: "work",
    });
    const privateCandidate = makePendingCandidate({
      id: "pc-private",
      boundary: "private",
    });

    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockImplementation((boundary) => {
        const all = [workCandidate, privateCandidate];
        return boundary ? all.filter((c) => c.boundary === boundary) : all;
      }),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });

    // Request with boundary=work
    const workRes = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=work",
    );
    expect(workRes.status).toBe(200);
    const workBody = await workRes.json();
    expect(workBody.candidates).toHaveLength(1);
    expect(workBody.candidates[0].id).toBe("pc-work");
    expect(ambientStore.listPromotionCandidates).toHaveBeenCalledWith("work");

    // Request with boundary=private
    const privateRes = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=private",
    );
    expect(privateRes.status).toBe(200);
    const privateBody = await privateRes.json();
    expect(privateBody.candidates).toHaveLength(1);
    expect(privateBody.candidates[0].id).toBe("pc-private");
    expect(ambientStore.listPromotionCandidates).toHaveBeenCalledWith(
      "private",
    );
  });

  it("should return proper JSON structure { ok: true, candidates: [...] }", async () => {
    const candidate = makePendingCandidate();

    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockReturnValue([candidate]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=work",
    );

    expect(res.status).toBe(200);
    const body = await res.json();

    // Verify top-level structure
    expect(body).toHaveProperty("ok", true);
    expect(body).toHaveProperty("candidates");
    expect(Array.isArray(body.candidates)).toBe(true);

    // Verify candidate shape
    const c = body.candidates[0];
    expect(c).toHaveProperty("id");
    expect(c).toHaveProperty("boundary");
    expect(c).toHaveProperty("entries");
    expect(c).toHaveProperty("suggestedFact");
    expect(c).toHaveProperty("suggestedKind");
    expect(c).toHaveProperty("confidence");
    expect(c).toHaveProperty("status");
    expect(c).toHaveProperty("createdAt");
  });

  it("should return 400 for invalid boundary query parameter", async () => {
    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockReturnValue([]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=invalid",
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Invalid boundary");
  });

  it("should return all pending candidates when no boundary is specified", async () => {
    const workCandidate = makePendingCandidate({
      id: "pc-work",
      boundary: "work",
    });
    const privateCandidate = makePendingCandidate({
      id: "pc-private",
      boundary: "private",
    });

    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi
        .fn()
        .mockReturnValue([workCandidate, privateCandidate]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates",
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.candidates).toHaveLength(2);
    expect(ambientStore.listPromotionCandidates).toHaveBeenCalledWith(
      undefined,
    );
  });

  it("should return 500 when ambientStore throws an error", async () => {
    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockImplementation(() => {
        throw new Error("Database error");
      }),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates?boundary=work",
    );

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Failed to list promotion candidates");
  });
});

describe("POST /api/v1/ambient/memory/promotion-candidates/:id/reject", () => {
  let deps: ApiDeps;

  beforeEach(() => {
    deps = createBaseDeps();
  });

  it("should mark a pending promotion candidate as rejected", async () => {
    const candidate = makePendingCandidate();
    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockReturnValue([candidate]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates/pc-1/reject",
      { method: "POST" },
    );

    expect(res.status).toBe(200);
    expect(ambientStore.savePromotionCandidate).toHaveBeenCalledWith({
      ...candidate,
      status: "rejected",
    });
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.candidate.status).toBe("rejected");
  });

  it("should return 404 when candidate does not exist", async () => {
    const ambientStore = {
      listTasks: vi.fn(),
      getTask: vi.fn(),
      saveTask: vi.fn(),
      listShortTermMemory: vi.fn(),
      saveShortTermMemory: vi.fn(),
      listLongTermMemory: vi.fn(),
      saveLongTermMemory: vi.fn(),
      listPromotionCandidates: vi.fn().mockReturnValue([]),
      savePromotionCandidate: vi.fn(),
    };

    const app = createApp({ ...deps, ambientStore });
    const res = await app.request(
      "/api/v1/ambient/memory/promotion-candidates/missing/reject",
      { method: "POST" },
    );

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Promotion candidate not found");
  });
});
