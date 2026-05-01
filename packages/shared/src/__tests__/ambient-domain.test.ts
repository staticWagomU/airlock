import { describe, expect, it } from "vitest";
import {
  longTermMemoryEntrySchema,
  shortTermMemoryEntrySchema,
} from "../ambient-memory.js";
import { actionPolicyRuleSchema } from "../ambient-policy.js";
import {
  ambientTaskSchema,
  deriveAmbientTaskDispatchPreference,
  deriveAmbientTaskExecutionTarget,
  inferAmbientTaskKindFromText,
  normalizeAmbientTask,
  parseAmbientTaskKindHint,
  stripAmbientTaskKindTags,
} from "../ambient-task.js";
import { boundarySchema } from "../boundary.js";
import { connectorCapabilitySchema } from "../connector-capability.js";
import { executorResultSchema } from "../executor-result.js";
import { taskPacketSchema, validateTaskPacketPolicy } from "../task-packet.js";

describe("Ambient domain schemas", () => {
  it("validates boundaries", () => {
    expect(boundarySchema.parse("work")).toBe("work");
    expect(boundarySchema.parse("private")).toBe("private");
    expect(() => boundarySchema.parse("unknown")).toThrow();
  });

  it("validates connector capabilities", () => {
    const result = connectorCapabilitySchema.parse({
      connector: "email",
      boundary: "work",
      modes: ["read", "draft"],
    });
    expect(result.modes).toEqual(["read", "draft"]);
  });

  it("validates action policy rules", () => {
    const result = actionPolicyRuleSchema.parse({
      boundary: "work",
      target: "email_send",
      level: "review",
      note: "human-triggered only",
    });
    expect(result.level).toBe("review");
  });

  it("validates ambient task shape", () => {
    const result = ambientTaskSchema.parse({
      id: "task-ambient-001",
      boundary: "work",
      source: {
        kind: "todo_text",
        sourceId: "todo:1",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: {
        text: "返信が必要そうなSlackを整理する",
        title: "Slack返信確認",
      },
      state: {
        kind: "enriched",
        approvalStatus: "needs_review",
      },
      enrichment: {
        summary: "関連スレッドを確認して返信草案を作る",
        goal: "返信に必要な情報を整理する",
        dueDateCandidate: "2026-04-04T09:00:00Z",
        nextActions: ["該当スレッド確認", "返信案作成"],
        relatedLinks: ["https://example.com/thread/123"],
        replyDraft: "承知しました。確認して本日中に返信します。",
        researchMemo: "過去の同種依頼を参照",
        confidence: 0.86,
        generatedAt: "2026-04-03T00:01:00Z",
      },
      evidence: [
        {
          sourceKind: "slack",
          sourceRef: "slack://channel/thread-123",
          excerpt: "今日中に確認お願いできますか",
          rationale: "返信要求と締切候補の根拠",
        },
      ],
      memoryRefs: {
        shortTerm: ["stm-1"],
        longTerm: ["ltm-1"],
      },
      dispatch: {
        preferredExecution: "local",
        localJobId: "job-local-1",
      },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:02:00Z",
      },
    });

    expect(result.boundary).toBe("work");
    expect(result.enrichment.confidence).toBeCloseTo(0.86);
  });

  it("derives dispatch preference from task signals", () => {
    const localTask = ambientTaskSchema.parse({
      id: "task-ambient-003",
      boundary: "work",
      source: {
        kind: "todo_text",
        sourceId: "todo:3",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: {
        text: "返信草案を作る",
      },
      state: {
        kind: "enriched",
        approvalStatus: "auto",
      },
      enrichment: {
        summary: "Slack返信の下書きを整理する",
        nextActions: [],
        relatedLinks: [],
        confidence: 0.7,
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
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    });

    expect(deriveAmbientTaskDispatchPreference(localTask)).toBe("local");
    expect(deriveAmbientTaskExecutionTarget(localTask)).toBe("local");

    const remoteTask = ambientTaskSchema.parse({
      id: "task-ambient-004",
      boundary: "work",
      source: {
        kind: "todo_text",
        sourceId: "todo:4",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: {
        text: "長いコード修正とテスト追加が必要".repeat(20),
      },
      state: {
        kind: "enriched",
        approvalStatus: "auto",
      },
      enrichment: {
        summary: "コード修正とテスト追加を行う",
        nextActions: ["修正", "テスト", "検証", "報告"],
        relatedLinks: ["https://example.com/repo"],
        confidence: 0.9,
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
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    });

    expect(deriveAmbientTaskDispatchPreference(remoteTask)).toBe("remote");
    expect(deriveAmbientTaskExecutionTarget(remoteTask)).toBe("remote");
  });

  it("rejects ambient task confidence out of range", () => {
    expect(() =>
      ambientTaskSchema.parse({
        id: "task-ambient-002",
        boundary: "private",
        source: {
          kind: "manual",
          sourceId: "manual:1",
          capturedAt: "2026-04-03T00:00:00Z",
        },
        original: {
          text: "新しいタスク",
        },
        state: {
          kind: "new",
          approvalStatus: "auto",
        },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 1.5,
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
          createdAt: "2026-04-03T00:00:00Z",
          updatedAt: "2026-04-03T00:00:00Z",
        },
      }),
    ).toThrow();
  });

  it("validates memory schemas", () => {
    expect(
      shortTermMemoryEntrySchema.parse({
        id: "stm-001",
        boundary: "work",
        kind: "communication_context",
        content: "Slackで返信待ち",
        sourceRefs: ["slack://thread/1"],
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
        expiresAt: "2026-04-10T00:00:00Z",
      }).kind,
    ).toBe("communication_context");

    expect(
      longTermMemoryEntrySchema.parse({
        id: "ltm-001",
        boundary: "private",
        kind: "project_fact",
        fact: "家計簿リポジトリは monorepo 構成",
        sourceRefs: ["task://123"],
        observedCount: 2,
        promotedFrom: ["stm-001"],
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      }).observedCount,
    ).toBe(2);
  });

  it("validates task packets", () => {
    const result = taskPacketSchema.parse({
      packetId: "packet-001",
      boundary: "work",
      requester: "work_crew",
      executionTarget: "remote",
      repo: {
        path: "/tmp/repo",
        branch: "feature/ambient",
      },
      objective: {
        title: "実装補助",
        description: "返信案作成のために設定読み取り箇所を調査する",
        successCriteria: ["設定箇所を特定する", "関連ファイルを要約する"],
      },
      context: {
        summary: "仕事Slack返信の背景確認",
        relevantFacts: ["今日中の返信が必要", "設定の参照元を知りたい"],
        relatedLinks: ["https://example.com/ticket/42"],
      },
      memoryRefs: {
        shortTerm: ["stm-1"],
        longTerm: [],
      },
      permissions: {
        filesystem: "workspace_write",
        network: "limited",
        git: "branch_write",
        externalComms: "forbidden",
      },
      tools: {
        allow: ["codex", "shell", "tests"],
      },
      outputs: {
        requirePatch: false,
        requireSummary: true,
        requireTestResults: true,
      },
      provenance: {
        taskId: "task-ambient-001",
        createdAt: "2026-04-03T00:00:00Z",
      },
    });

    expect(result.executionTarget).toBe("remote");
    expect(result.tools.allow).toContain("codex");
  });

  it("rejects ambiguous boundary in task packet", () => {
    expect(() =>
      taskPacketSchema.parse({
        packetId: "packet-002",
        boundary: "ambiguous",
        requester: "work_crew",
        executionTarget: "local",
        repo: { path: "/tmp/repo" },
        objective: {
          title: "bad packet",
          description: "should fail",
          successCriteria: [],
        },
        context: {
          summary: "bad",
          relevantFacts: [],
          relatedLinks: [],
        },
        memoryRefs: {
          shortTerm: [],
          longTerm: [],
        },
        permissions: {
          filesystem: "read_only",
          network: "none",
          git: "read_only",
          externalComms: "forbidden",
        },
        tools: { allow: [] },
        outputs: {
          requirePatch: false,
          requireSummary: true,
          requireTestResults: false,
        },
        provenance: {
          taskId: "task-ambient-002",
          createdAt: "2026-04-03T00:00:00Z",
        },
      }),
    ).toThrow();
  });

  it("flags incoherent task packet policies", () => {
    const issues = validateTaskPacketPolicy(
      taskPacketSchema.parse({
        packetId: "packet-003",
        boundary: "work",
        requester: "work_crew",
        executionTarget: "remote",
        repo: { path: "/tmp/repo" },
        objective: {
          title: "investigate",
          description: "investigate",
          successCriteria: [],
        },
        context: {
          summary: "investigate",
          relevantFacts: [],
          relatedLinks: ["https://example.com/task/1"],
        },
        memoryRefs: {
          shortTerm: [],
          longTerm: [],
        },
        permissions: {
          filesystem: "read_only",
          network: "none",
          git: "read_only",
          externalComms: "forbidden",
        },
        tools: { allow: ["codex"] },
        outputs: {
          requirePatch: true,
          requireSummary: true,
          requireTestResults: true,
        },
        provenance: {
          taskId: "task-ambient-003",
          createdAt: "2026-04-03T00:00:00Z",
        },
      }),
    );

    expect(issues.length).toBeGreaterThan(0);
    expect(
      issues.some((issue) => issue.field === "permissions.filesystem"),
    ).toBe(true);
  });

  it("accepts AmbientTask with optional classification field", () => {
    const result = ambientTaskSchema.parse({
      id: "task-ambient-classified",
      boundary: "work",
      source: {
        kind: "todo_text",
        sourceId: "todo:cls",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: {
        text: "Classified task test",
      },
      state: {
        kind: "enriched",
        approvalStatus: "auto",
      },
      enrichment: {
        summary: "Testing classification",
        nextActions: [],
        relatedLinks: [],
        confidence: 0.8,
      },
      evidence: [],
      memoryRefs: { shortTerm: [], longTerm: [] },
      dispatch: { preferredExecution: "none" },
      classification: {
        boundary: "work",
        boundaryConfidence: "high",
        executionMode: "ai",
        modeConfidence: "medium",
        classifiedAt: "2026-04-03T01:00:00Z",
      },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T01:00:00Z",
      },
    });

    expect(result.classification).toBeDefined();
    expect(result.classification?.boundary).toBe("work");
    expect(result.classification?.executionMode).toBe("ai");
    expect(result.classification?.boundaryConfidence).toBe("high");
    expect(result.classification?.modeConfidence).toBe("medium");
  });

  it("accepts AmbientTask without classification field (backward compat)", () => {
    const result = ambientTaskSchema.parse({
      id: "task-ambient-no-cls",
      boundary: "private",
      source: {
        kind: "manual",
        sourceId: "manual:nocls",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: { text: "No classification" },
      state: { kind: "new", approvalStatus: "auto" },
      enrichment: {
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
      evidence: [],
      memoryRefs: { shortTerm: [], longTerm: [] },
      dispatch: { preferredExecution: "none" },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    });

    expect(result.classification).toBeUndefined();
  });

  it("rejects AmbientTask with invalid classification", () => {
    expect(() =>
      ambientTaskSchema.parse({
        id: "task-ambient-bad-cls",
        boundary: "work",
        source: {
          kind: "todo_text",
          sourceId: "todo:badcls",
          capturedAt: "2026-04-03T00:00:00Z",
        },
        original: { text: "Bad classification" },
        state: { kind: "new", approvalStatus: "auto" },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 0.5,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        classification: {
          boundary: "invalid_boundary",
          boundaryConfidence: "high",
          executionMode: "ai",
          modeConfidence: "medium",
          classifiedAt: "2026-04-03T00:00:00Z",
        },
        audit: {
          createdAt: "2026-04-03T00:00:00Z",
          updatedAt: "2026-04-03T00:00:00Z",
        },
      }),
    ).toThrow();
  });

  it("validates executor results", () => {
    const result = executorResultSchema.parse({
      packetId: "packet-001",
      boundary: "private",
      executionTarget: "local",
      status: "succeeded",
      summary: "差分調査と要約を完了",
      patchRef: "patch://packet-001",
      verificationResults: [
        {
          name: "unit tests",
          status: "passed",
          details: "3 tests passed",
        },
      ],
      followUps: ["必要なら PR 作成前に human review"],
      approvalRequired: true,
      startedAt: "2026-04-03T00:00:00Z",
      finishedAt: "2026-04-03T00:10:00Z",
    });

    expect(result.status).toBe("succeeded");
    expect(result.approvalRequired).toBe(true);
  });

  it("defaults AmbientTask.kind to 'coding' when omitted", () => {
    const result = ambientTaskSchema.parse({
      id: "task-ambient-kind-default",
      boundary: "private",
      source: {
        kind: "manual",
        sourceId: "manual:kind-default",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: { text: "kind を未指定" },
      state: { kind: "new", approvalStatus: "auto" },
      enrichment: {
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
      evidence: [],
      memoryRefs: { shortTerm: [], longTerm: [] },
      dispatch: { preferredExecution: "none" },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    });

    expect(result.kind).toBe("coding");
  });

  it("accepts AmbientTask.kind = 'harness'", () => {
    const result = ambientTaskSchema.parse({
      id: "task-ambient-kind-harness",
      kind: "harness",
      boundary: "private",
      source: {
        kind: "manual",
        sourceId: "manual:kind-harness",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: { text: "Airlock 自体の改善" },
      state: { kind: "new", approvalStatus: "auto" },
      enrichment: {
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
      evidence: [],
      memoryRefs: { shortTerm: [], longTerm: [] },
      dispatch: { preferredExecution: "none" },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    });

    expect(result.kind).toBe("harness");
  });

  it("normalizeAmbientTask backfills missing kind to 'coding'", () => {
    const legacy = {
      id: "legacy-task",
      boundary: "private" as const,
      source: {
        kind: "manual" as const,
        sourceId: "manual:legacy",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: { text: "legacy" },
      state: { kind: "new" as const, approvalStatus: "auto" as const },
      enrichment: {
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
      evidence: [],
      memoryRefs: { shortTerm: [], longTerm: [] },
      dispatch: { preferredExecution: "none" as const },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    };

    expect(normalizeAmbientTask(legacy).kind).toBe("coding");
  });

  it("normalizeAmbientTask preserves explicit kind", () => {
    const harness = {
      id: "harness-task",
      kind: "harness" as const,
      boundary: "private" as const,
      source: {
        kind: "manual" as const,
        sourceId: "manual:harness",
        capturedAt: "2026-04-03T00:00:00Z",
      },
      original: { text: "harness" },
      state: { kind: "new" as const, approvalStatus: "auto" as const },
      enrichment: {
        nextActions: [],
        relatedLinks: [],
        confidence: 0.5,
      },
      evidence: [],
      memoryRefs: { shortTerm: [], longTerm: [] },
      dispatch: { preferredExecution: "none" as const },
      audit: {
        createdAt: "2026-04-03T00:00:00Z",
        updatedAt: "2026-04-03T00:00:00Z",
      },
    };

    expect(normalizeAmbientTask(harness).kind).toBe("harness");
  });

  it("parses task kind hints from aliases and text tags", () => {
    expect(parseAmbientTaskKindHint("agent:harness")).toBe("harness");
    expect(parseAmbientTaskKindHint(true)).toBe("harness");
    expect(inferAmbientTaskKindFromText("Improve Airlock @harness")).toBe(
      "harness",
    );
    expect(stripAmbientTaskKindTags("Improve Airlock @harness")).toBe(
      "Improve Airlock",
    );
  });

  it("rejects unknown AmbientTask.kind", () => {
    expect(() =>
      ambientTaskSchema.parse({
        id: "task-ambient-kind-bad",
        kind: "unknown_kind",
        boundary: "private",
        source: {
          kind: "manual",
          sourceId: "manual:kind-bad",
          capturedAt: "2026-04-03T00:00:00Z",
        },
        original: { text: "未知の kind" },
        state: { kind: "new", approvalStatus: "auto" },
        enrichment: {
          nextActions: [],
          relatedLinks: [],
          confidence: 0.5,
        },
        evidence: [],
        memoryRefs: { shortTerm: [], longTerm: [] },
        dispatch: { preferredExecution: "none" },
        audit: {
          createdAt: "2026-04-03T00:00:00Z",
          updatedAt: "2026-04-03T00:00:00Z",
        },
      }),
    ).toThrow();
  });
});
