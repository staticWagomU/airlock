# Symphony 実装計画

## 概要

Symphony は個人向けアンビエントコーディングオーケストレーター（TypeScript 実装）。
SPEC.md inspired fork として、inbox.txt トラッカー + トリアージ層 + 分散ワーカーを追加し、Obsidian Vault を正本とするイベントドリブン型の自律システムを構築する。

## Step 1〜4: 完了済み（省略）

Step 1 (shared パッケージ)、Step 2 (server パッケージ)、Step 3 (UI + web-app)、Step 4 (electron-app) は完了。

## Step 5: 残 TODO + アンビエントエージェント基盤

design-ambient-agent.md を基にした設計相談で決定した方針。

### Phase 1: 内部リファクタ (依存なし、安全)

- [x] 5.1 BaseSessionState を @symphony/shared に追加
  - ファイル: `packages/shared/src/agent-runner.ts`
  - `BaseSessionState { session, status, tokenUsage }` インターフェース + zod スキーマ
  - shared の index.ts から export

- [x] 5.2 ClaudeCodeRunner / CodexRunner を BaseSessionState extends に変更
  - `ClaudeSessionState extends BaseSessionState { process }`
  - `CodexSessionState extends BaseSessionState { responseId, abortController }`
  - 重複する SessionState 定義を削除

- [x] 5.3 セッション cleanup 機構
  - `BaseSessionState` に `completedAt?: number` を追加
  - AgentRunner インターフェースに `cleanup(session: AgentSession): void` を追加
  - 各 Runner に TTL ベース GC: `startGC(intervalMs, ttlMs)` + `dispose()`
  - Orchestrator の reconcile() で completed/failed 時に `cleanup()` 呼び出し

- [x] 5.4 JSON バリデーション用 zod スキーマ
  - ファイル: `packages/server/src/schemas/claude-cli-stream.ts`
    - `claudeStreamEventSchema` (usage, content, result フィールド)
  - ファイル: `packages/server/src/schemas/openai-response.ts`
    - `openAICompletedDataSchema` (id, usage フィールド)
  - 外部 API の型なので server 内に配置 (shared ではない)

- [x] 5.5 両 Runner の JSON パース部分をスキーマベースに修正
  - `claude-code-runner.ts`: JSON.parse → claudeStreamEventSchema.safeParse
  - `codex-runner.ts`: event.data as → openAI スキーマで safeParse

### Phase 2: Heartbeat 拡張

- [x] 5.6 HeartbeatSummary 型拡張
  - `packages/shared/src/ws-events.ts` に追加:
    - `retryQueueCount: number`
    - `tokenTotals: TokenUsage`
    - `runningSessions: Array<{ taskId, sessionId, status, elapsedMs }>`
  - zod スキーマも更新

- [x] 5.7 WsServer.startHeartbeat の getSnapshot 拡張
  - Orchestrator.getSnapshot() から追加データを取得
  - runningSessions の elapsedMs 計算

- [x] 5.8 Web クライアントで Heartbeat データを store に反映
  - `ws-client.ts` の heartbeat-summary ハンドラ実装
  - store に heartbeat state 追加

### Phase 3: メモリストレージ (SQLite)

- [x] 5.9 better-sqlite3 依存追加
  - `pnpm add better-sqlite3 -F @symphony/server`
  - `pnpm add -D @types/better-sqlite3 -F @symphony/server`

- [x] 5.10 MemoryStore インターフェース定義
  - ファイル: `packages/shared/src/memory.ts`
  - `MemoryEntry { key, value, repo?, tags?, createdAt, updatedAt }`
  - `MemoryStore` インターフェース: save, get, delete, list, toMarkdown

- [x] 5.11 SqliteMemoryStore 実装
  - ファイル: `packages/server/src/sqlite-memory-store.ts`
  - memory テーブル + CRUD + toMarkdown (フィルタ付き)
  - sessions テーブル + metrics テーブル

### Phase 4: Triage API 接続

- [x] 5.12 OpenAITriageClient 実装
  - ファイル: `packages/server/src/llm-triage-client.ts` (既存ファイル修正)
  - fetch ベース (SDK 非依存)、gpt-4o-mini デフォルト
  - response_format: json_object
  - レスポンス用 zod スキーマ (server/src/schemas/)
  - エラーハンドリング: タイムアウト、API エラー → MockLLMTriageClient にフォールバック

### Step 6: アンビエントエージェント基盤 (design-ambient-agent.md Phase 1-4)

design-ambient-agent.md の全 4 Phase を実装完了。

#### Phase 1: 基盤 (依存なし、並列実装可能)

- [x] 6.1 shared 型追加 + WorkflowConfig 拡張
  - `packages/shared/src/sub-agent.ts`: SubAgentTask, SubAgentTaskStatus 型 + zod
  - `packages/shared/src/mcp-config.ts`: MCPServerConfig 型 + zod
  - `packages/shared/src/context-compressor.ts`: ContextCompressorConfig, AgentMessage 型 + zod
  - `packages/shared/src/agent-runner.ts`: AgentTool, AgentRunnerConfig, ApprovalPolicy, SandboxMode 追加
  - `packages/shared/src/workflow-config.ts`: memory, subAgents, mcp, context セクション追加
  - `packages/shared/src/index.ts`: 全新規型を re-export

- [x] 6.2 ContextCompressor 実装
  - `packages/server/src/context-compressor.ts`
  - Yagi アルゴリズム: compressThreshold 超過 → 古いメッセージを要約 → summary + "I understood" + 最新 N 件
  - カスタム compressFn 注入可能、失敗時は元メッセージを保持 (安全側)

#### Phase 2: 実行エンジン (Phase 1 依存)

- [x] 6.3 PromptBuilder 実装
  - `packages/server/src/prompt-builder.ts`
  - MemoryStore.toMarkdown() + 環境情報 + ツール一覧 → Liquid テンプレートに注入
  - toMarkdown() 失敗時は空文字にフォールバック

- [x] 6.4 SubAgentManager 実装
  - `packages/server/src/sub-agent-manager.ts`
  - spawn/getResult/list/runningCount/cleanup/dispose
  - maxConcurrent 制限、fire-and-forget 実行、sequential ID (sa-1, sa-2, ...)

- [x] 6.5 MCPManager 実装
  - `packages/server/src/mcp-manager.ts`
  - MCPTransport インターフェース + MockMCPTransport
  - 部分初期化 (一部サーバー失敗でも他は成功)
  - ツール名は "serverName.toolName" 形式でプレフィックス

#### Phase 3: 統合 (Phase 2 依存)

- [x] 6.6 Orchestrator 統合 + Built-in Tools
  - `packages/server/src/built-in-tools.ts`: memory_save/get/list/delete, sub_agent, get_sub_agent_result
  - `packages/server/src/orchestrator.ts`: OrchestratorDeps に promptBuilder, subAgentManager, mcpManager, memoryStore, contextCompressor を追加 (全て optional、後方互換)
  - registerBuiltInTools(): PromptBuilder があれば memory/subAgent/MCP ツールを自動登録
  - reconcile() で SubAgentManager.cleanup() を呼び出し
  - `packages/server/src/api.ts`: SubAgent + Memory REST エンドポイント追加
  - `packages/server/src/index.ts`: 全新規モジュールを re-export

#### Phase 4: 体験 (Phase 3 依存)

- [x] 6.7 Web UI 拡張
  - `packages/ui/src/SubAgentPanel.tsx`: サブエージェント一覧、ステータスバッジ、詳細展開
  - `packages/ui/src/MemoryViewer.tsx`: メモリエントリテーブル、削除機能
  - `packages/ui/src/Layout.tsx`: "SubAgents" / "Memory" ナビゲーション項目追加
  - `packages/web-app/src/store.ts`: subAgents, memoryEntries state 追加
  - `packages/web-app/src/api-client.ts`: fetchSubAgents, fetchMemoryEntries, deleteMemoryEntry 追加
  - `packages/web-app/src/App.tsx`: SubAgentPanel, MemoryViewer ビューを統合

#### Phase 5: Tidy After (構造整理)

- [x] 6.8 全変更セットの最終構造整理
  - biome lint & format: 全ファイル修正 (unused imports, format, non-null assertion)
  - TypeScript ビルドエラー修正: AgentRunner モックに cleanup 追加、Promise.withResolvers ポリフィル、型キャスト修正
  - import パス一貫性確認: 全 ESM import に .js 拡張子あり
  - shared/server 間の型重複なし確認
  - 全テスト通過確認

## 設計判断

- メモリストレージはハイブリッド: 裏方 (memory, sessions, metrics) = SQLite、ユーザー向け (tasks, workflow, inbox) = Markdown
- SQLite DB パス: `~/.symphony/symphony.db`
- 外部 API のレスポンス型は server 内に配置 (shared は Symphony 内部プロトコルのみ)
- OpenAI Triage は fetch 直接 (SDK 非依存で軽量に)
- Heartbeat は拡張するがトラフィック量に注意
- SubAgentManager: Promise ベースの fire-and-forget 実行 (Yagi の goroutine 方式を TS に翻訳)
- MCPManager: Transport インターフェースで実装を差し替え可能 (テスト時は MockMCPTransport)
- Built-in Tools: RunnableAgentTool 型で AgentTool に run 関数を付加 (shared の AgentTool は run なし)
- ContextCompressor: compressFn 注入パターンで LLM 実装を遅延バインディング
- OrchestratorDeps: 新依存は全て optional でゼロ設定でも動作 (後方互換)

## Step 7: SPEC 準拠アラインメント

### 目的

オリジナル SPEC.md（OpenAI Symphony Service Specification Draft v1）にアラインメントする。
本プロジェクトは引き続き「SPEC inspired fork」であるが、SPEC のコア概念（状態マシン、ライフサイクル、スケジューリング、安全性）を忠実に実装することで、SPEC 準拠度を 55-60% → 85-90% に向上させる。

#### 変更しない部分（このプロジェクト独自のまま維持）

- トラッカー: inbox.txt + task markdown（Linear ではない）
- 独自拡張: トリアージエンジン、サブエージェント、MCP統合、コンテキスト圧縮、メモリストア
- UI: React ダッシュボード + Electron
- エージェント統合: Claude Code CLI / OpenAI API（Codex app-server JSON-RPC ではない）

#### SPEC に合わせる部分（本ステップのスコープ）

1. Run Attempt 11フェーズライフサイクル（SPEC §7.2）
2. Live Session（SPEC §4.1.6 準拠）
3. Released 状態（SPEC §7.1 の5状態モデル）
4. 優先度ソート（SPEC §8.2: priority asc → created_at asc → identifier lexicographic）
5. Per-state 並行実行制限（SPEC §8.3）
6. ブロッカー判定（SPEC §8.2）
7. Continuation retry（SPEC §8.4: 正常終了後 1秒固定遅延）
8. 指数バックオフリトライ精密化（SPEC §8.4）
9. Stall detection（SPEC §8.5 Part A）
10. Startup terminal cleanup（SPEC §8.6）
11. Approval policy / Sandbox mode（SPEC §10.5）
12. Turn timeout / Read timeout / Stall timeout — 3種タイムアウト（SPEC §10.6）

---

### Phase 1: 型定義の拡張（packages/shared）

#### 7.1 Run Attempt Lifecycle — 11フェーズ（SPEC §7.2）

現状: なし（暗黙的に running → completed/failed のみ）
変更: 11段階の明示的なフェーズを型として定義

ファイル: `packages/shared/src/run-attempt.ts`（新規）

```typescript
export const RUN_ATTEMPT_PHASES = [
  "preparing_workspace",
  "building_prompt",
  "launching_agent_process",
  "initializing_session",
  "streaming_turn",
  "finishing",
  "succeeded",
  "failed",
  "timed_out",
  "stalled",
  "canceled_by_reconciliation",
] as const;

export type RunAttemptPhase = (typeof RUN_ATTEMPT_PHASES)[number];

export const TERMINAL_PHASES: RunAttemptPhase[] = [
  "succeeded", "failed", "timed_out", "stalled", "canceled_by_reconciliation",
];

export interface RunAttempt {
  taskId: string;
  taskIdentifier: string;       // human-readable identifier
  attempt: number | null;       // null = first run, >= 1 = retry/continuation
  workspacePath: string;
  startedAt: string;            // ISO-8601
  phase: RunAttemptPhase;
  error?: string;
}
```

設計意図: SPEC は "Distinct terminal reasons are important because retry logic and logs differ" と明記。
failed / timed_out / stalled / canceled_by_reconciliation を区別することで、リトライ戦略とログの精度が向上する。

- [x] 7.1a RunAttemptPhase 型 + zod スキーマ定義
- [x] 7.1b RunAttempt インターフェース + zod スキーマ定義
- [x] 7.1c TERMINAL_PHASES 定数 + isTerminalPhase() ヘルパー
- [x] 7.1d テスト: フェーズ列挙、terminal 判定

#### 7.2 Live Session — SPEC §4.1.6 準拠

現状の問題: BaseSessionState は session, status, tokenUsage, completedAt のみ。
SPEC の Live Session フィールド（last_codex_event, last_codex_timestamp, turn_count 等）が欠落。

ファイル: `packages/shared/src/agent-runner.ts`（変更）

```typescript
// 既存の AgentSession はそのまま維持

// Live Session を SPEC §4.1.6 に合わせて拡張
export interface LiveSession {
  sessionId: string;            // <threadId>-<turnId>
  threadId: string;
  turnId: string;
  agentPid: string | null;      // SPEC: codex_app_server_pid
  lastAgentEvent: string | null;
  lastAgentTimestamp: string | null;
  lastAgentMessage: string | null;
  // Token tracking（SPEC: 絶対値 + 差分検出用 last_reported）
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastReportedInputTokens: number;
  lastReportedOutputTokens: number;
  lastReportedTotalTokens: number;
  turnCount: number;            // turns started within current worker lifetime
}
```

Session ID 生成規則: `<thread_id>-<turn_id>` — SPEC §4.2 に準拠。

- [x] 7.2a LiveSession インターフェース + zod スキーマ定義
- [x] 7.2b createLiveSession() ファクトリ関数
- [x] 7.2c テスト: LiveSession 作成、token 更新

#### 7.3 Orchestration Claim State — Released 状態の追加（SPEC §7.1）

SPEC §7.1 の5状態: Unclaimed / Claimed / Running / RetryQueued / Released

設計判断: タスク状態（9状態の TaskState）はこのプロジェクト独自の拡張として維持。
オーケストレーター内部に SPEC 準拠の claim 状態を別概念として管理する。
TaskState = タスクのライフサイクル（トリアージ含む）、ClaimState = オーケストレーターの内部制御状態。

ファイル: `packages/shared/src/orchestration-state.ts`（新規）

```typescript
export const CLAIM_STATES = [
  "unclaimed", "claimed", "running", "retry_queued", "released",
] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];

// SPEC §4.1.8
export interface AggregateTotals {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  secondsRunning: number;
}

export interface RateLimitSnapshot {
  requestsRemaining: number | null;
  tokensRemaining: number | null;
  resetAt: string | null;
}
```

- [x] 7.3a ClaimState 型 + zod スキーマ定義
- [x] 7.3b AggregateTotals, RateLimitSnapshot 型 + zod
- [x] 7.3c テスト: ClaimState 列挙

#### 7.4 RetryEntry 拡張 — SPEC §4.1.7 準拠

現状の RetryEntry を SPEC に合わせて拡張。

ファイル: `packages/shared/src/runtime-snapshot.ts`（変更）

```typescript
export interface RetryEntry {
  taskId: string;
  identifier: string;           // 追加: human-readable ID for logs/status
  attempt: number;              // 1-based
  dueAtMs: number;              // 変更: ISO文字列 → monotonic timestamp
  timerHandle: unknown;         // 追加: runtime-specific timer reference
  error: string | null;
  isContinuation: boolean;      // 追加: continuation retry かどうか
}
```

- [x] 7.4a RetryEntry 型変更 + zod スキーマ更新
- [x] 7.4b 既存テスト修正（dueAt → dueAtMs）

#### 7.5 RunningEntry 拡張 — Live Session + RunAttempt 統合

ファイル: `packages/shared/src/runtime-snapshot.ts`（変更）

```typescript
export interface RunningEntry {
  task: TaskMarkdown;
  session: AgentSession;
  liveSession: LiveSession;     // 追加: SPEC §4.1.6
  runAttempt: RunAttempt;       // 追加: SPEC §7.2
  startedAt: string;
}
```

- [x] 7.5a RunningEntry 型変更 + zod スキーマ更新
- [x] 7.5b 既存テスト修正

#### 7.6 WorkflowConfig 拡張 — codex/agent セクション

ファイル: `packages/shared/src/workflow-config.ts`（変更）

```typescript
// agent セクション拡張
agent: {
  max_concurrent_agents: number;
  max_retry_backoff_ms: number;
  max_concurrent_agents_by_state: Record<string, number>;  // 追加: SPEC §5.3.5
  max_turns: number;                                        // 追加: SPEC §6.4
};

// codex セクション追加: SPEC §5.3.6
codex: {
  command: string;              // default: "codex app-server"
  approval_policy: string;      // pass-through to agent
  thread_sandbox: string;
  turn_sandbox_policy: string;
  turn_timeout_ms: number;      // default: 3600000 (1h)
  read_timeout_ms: number;      // default: 5000
  stall_timeout_ms: number;     // default: 300000 (5m)
};
```

- [x] 7.6a agent セクションに max_concurrent_agents_by_state, max_turns 追加
- [x] 7.6b codex セクション新規追加 + zod スキーマ（デフォルト値付き）
- [x] 7.6c 既存テスト修正

#### 7.7 RuntimeSnapshot 拡張 — SPEC §13.3

ファイル: `packages/shared/src/runtime-snapshot.ts`（変更）

```typescript
export interface RuntimeSnapshot {
  // 既存フィールド...
  completed: string[];                        // 追加: bookkeeping set
  codexTotals: AggregateTotals;              // 追加: SPEC §13.3
  codexRateLimits: RateLimitSnapshot | null; // 追加: SPEC §13.3
}
```

- [x] 7.7a RuntimeSnapshot 型変更 + zod スキーマ更新
- [x] 7.7b 既存テスト修正

#### 7.8 shared/src/index.ts — re-export 追加

- [x] 7.8a run-attempt.ts, orchestration-state.ts の全 export を index.ts に追加

---

### Phase 2: エラーモデル（packages/server）

#### 7.9 カスタムエラークラス

ファイル: `packages/server/src/errors.ts`（新規）

```typescript
/** SPEC §10.6: turn_timeout_ms exceeded */
export class TurnTimeoutError extends Error { name = "TurnTimeoutError"; }

/** SPEC §8.5: stall_timeout_ms exceeded */
export class StallError extends Error { name = "StallError"; }

/** SPEC §7.2: canceled by reconciliation */
export class ReconciliationCancelError extends Error { name = "ReconciliationCancelError"; }

/** SPEC §10.6: read_timeout_ms during session init */
export class ReadTimeoutError extends Error { name = "ReadTimeoutError"; }

/** SPEC §10.5: agent requested user input → hard failure */
export class UserInputRequiredError extends Error { name = "UserInputRequiredError"; }
```

これらのエラー種別により、workerAttempt() で catch した error の型に応じて
RunAttemptPhase を failed / timed_out / stalled / canceled_by_reconciliation に分岐できる。

- [x] 7.9a errors.ts 新規作成（5クラス）
- [x] 7.9b テスト: 各エラーの name プロパティ確認

---

### Phase 3: ワークスペース強化（packages/server）

#### 7.10 before_run フック呼び出しを Orchestrator に移動

現状: workspace-manager は after_create と before_remove のみ対応。
SPEC §9.4 では before_run / after_run も定義されている。

before_run / after_run は WorkspaceManager ではなく Orchestrator の workerAttempt() で呼ぶ。
（ワークスペースのライフサイクルではなく、実行のライフサイクルに属するフック）

- [x] 7.10a Orchestrator.workerAttempt() に before_run フック呼び出し追加
- [x] 7.10b Orchestrator.workerAttempt() の finally に after_run フック呼び出し追加
- [x] 7.10c テスト: before_run 失敗 → RunAttempt.phase = "failed"
- [x] 7.10d テスト: after_run 失敗 → ログのみ、無視

---

### Phase 4: エージェントランナー強化（packages/server）

#### 7.11 3種タイムアウト実装（SPEC §10.6）

| タイムアウト | 用途 | デフォルト | 実装箇所 |
|---|---|---|---|
| read_timeout_ms | セッション初期化の応答待ち | 5000ms | AgentRunner.initialize() |
| turn_timeout_ms | 1ターン全体の実行時間上限 | 3600000ms (1h) | consumeAgentEvents() |
| stall_timeout_ms | 最後のイベントからの無応答 | 300000ms (5m) | reconcileStalls() |

- [x] 7.11a base-agent-runner.ts: initialize() に readTimeoutMs オプション追加
- [x] 7.11b orchestrator.ts: consumeAgentEvents() に turn_timeout_ms で Promise.race
- [x] 7.11c orchestrator.ts: reconcileStalls() で stall_timeout_ms チェック（Phase 5 で実装）
- [x] 7.11d テスト: read timeout → ReadTimeoutError
- [x] 7.11e テスト: turn timeout → TurnTimeoutError

#### 7.12 Approval Policy / Sandbox Mode 適用（SPEC §10.5）

SPEC は approval/sandbox を "implementation-defined" としている。
codex 設定から読み取り、各 AgentRunner に渡す。

Trust Posture（ドキュメント化 — SPEC §10.5 要件）:
- 個人用途のため high-trust 環境を前提
- デフォルト: approval_policy = "never"（自動承認）
- デフォルト: sandboxMode = "workspace-write"（ワークスペース内書き込み許可）
- user-input-required → hard failure（UserInputRequiredError）

- [x] 7.12a AgentRunner.initialize() にポリシーオプション追加
- [x] 7.12b ClaudeCodeRunner: approval_policy に応じた CLI フラグ生成
- [x] 7.12c CodexRunner: API パラメータにポリシー反映
- [x] 7.12d テスト: ポリシーが正しく渡されることを確認

---

### Phase 5: オーケストレーター全面改修（packages/server）— 最大の変更

#### 7.13 tick() 再設計 — SPEC §8.1 準拠

```
現在の tick():
  processPendingTriage → reconcile → fetchCandidates → sortForDispatch → dispatch

SPEC 準拠の tick():
  1. reconcile()                     — SPEC §8.1 step 1
  2. validateConfig()                — SPEC §8.1 step 2（失敗時は dispatch スキップ）
  3. processPendingTriage()          — このプロジェクト独自
  4. fetchCandidates()               — SPEC §8.1 step 3
  5. sortForDispatch()               — SPEC §8.1 step 4
  6. dispatch()                      — SPEC §8.1 step 5
  7. emitHeartbeat()                 — SPEC §8.1 step 6
```

- [x] 7.13a tick() の実行順序変更
- [x] 7.13b validateConfig() 実装（SPEC §6.3: workflow loadable, tracker.kind, codex.command）
- [x] 7.13c テスト: validation 失敗 → dispatch スキップ、reconcile は実行

#### 7.14 workerAttempt() — 11フェーズ実装（SPEC §7.2）

dispatch() から workerAttempt() を分離。各フェーズで RunAttempt.phase を明示的に遷移。

```
workerAttempt(task, attempt):
  1. preparing_workspace   → createWorkspace + after_create hook
  2. building_prompt       → workflow template rendering
  3. launching_agent_process → agent spawn（agentRunner.initialize）
  4. initializing_session  → session handshake 完了
  5. streaming_turn        → multi-turn loop（max_turns まで）
     └─ ターン完了ごとに task 状態チェック、active なら次ターン
  6. finishing             → after_run hook
  7. succeeded             → 正常完了

  catch:
  8. failed                → 一般エラー
  9. timed_out             → TurnTimeoutError
  10. stalled              → StallError
  11. canceled_by_reconciliation → ReconciliationCancelError
```

Multi-turn ループ（SPEC §7.1 nuance）:
- 最初のターンは full rendered prompt
- continuation turn は "Continue working on the task." のみ（thread history に元プロンプトがある前提）
- max_turns に到達するか、task が active でなくなったら break

- [x] 7.14a workerAttempt() 新規実装
- [x] 7.14b dispatch() から workerAttempt() を fire-and-forget で起動
- [x] 7.14c updateRunAttemptPhase() — フェーズ遷移 + イベント emit
- [x] 7.14d multi-turn loop 実装
- [x] 7.14e テスト: 正常フロー → 全フェーズ遷移
- [x] 7.14f テスト: Phase 1 失敗 → preparing_workspace で止まる
- [x] 7.14g テスト: Phase 2 失敗 → building_prompt で止まる
- [x] 7.14h テスト: TurnTimeoutError → timed_out

#### 7.15 sortForDispatch() — 優先度修正（SPEC §8.2）

現状のバグ: `b.priority - a.priority`（降順）。SPEC は priority ascending（1が最高、null は最後）。

```typescript
// SPEC §8.2 準拠
1. priority ascending (null sorts last)
2. created_at oldest first
3. identifier lexicographic tie-breaker
```

- [x] 7.15a sortForDispatch() を SPEC 準拠に修正
- [x] 7.15b テスト: priority 1 < 2 < 3 < null
- [x] 7.15c テスト: 同一 priority → created_at 昇順
- [x] 7.15d テスト: 同一 priority + created_at → id 辞書順

#### 7.16 Per-state 並行実行制限（SPEC §8.3）

```typescript
hasAvailableSlot(task):
  1. Global: max_concurrent_agents - running.size > 0
  2. Per-state: max_concurrent_agents_by_state[state.toLowerCase()] 存在時にチェック
```

dispatch() を修正し、候補ごとに hasAvailableSlot() をチェック。
スロットがない候補はスキップ（次の候補を試す）。

- [x] 7.16a hasAvailableSlot(task) 実装
- [x] 7.16b dispatch() で候補ごとにスロットチェック
- [x] 7.16c テスト: global 制限超過 → dispatch 停止
- [x] 7.16d テスト: per-state 制限超過 → 当該 state の候補スキップ、他 state は dispatch

#### 7.17 ブロッカー判定（SPEC §8.2）

SPEC ルール: "If the issue state is Todo, do not dispatch when any blocker is non-terminal."
このプロジェクトでは unclaimed 状態が Todo に相当。

```typescript
isBlockedByNonTerminal(task):
  if task.state !== "unclaimed" → false
  for blockerId of task.blocked_by:
    blockerState = getTaskState(blockerId)
    if blockerState && !isTerminalState(blockerState) → true
  return false
```

- [x] 7.17a isBlockedByNonTerminal() 実装
- [x] 7.17b fetchCandidates() にブロッカーフィルタ追加
- [x] 7.17c テスト: blocked_by に running タスクあり → dispatch しない
- [x] 7.17d テスト: blocked_by に done タスクのみ → dispatch する
- [x] 7.17e テスト: blocked_by 空 → dispatch する

#### 7.18 Continuation Retry + 指数バックオフ（SPEC §8.4）

```typescript
scheduleRetry(taskId, identifier, attempt, error, isContinuation):
  // Cancel existing timer — SPEC §8.4
  clearTimeout(existing.timerHandle)

  delay = isContinuation
    ? 1000                                                    // SPEC: fixed 1s
    : min(10000 * 2^(attempt - 1), max_retry_backoff_ms)     // SPEC: exponential

  timerHandle = setTimeout(handleRetryFired, delay)
  retryAttempts.set(taskId, { ... })
```

Worker Exit ハンドリング（SPEC §7.3）:
- Normal exit (succeeded) → scheduleRetry(attempt=1, isContinuation=true)
- Abnormal exit (failed/timed_out/stalled) → scheduleRetry(attempt=prev+1, isContinuation=false)

Retry Fired ハンドリング（SPEC §8.4）:
1. fetchCandidates()
2. find by taskId → 見つからない → releaseClaim
3. 見つかった + eligible → dispatch / スロットなし → requeue with "no available slots"
4. 見つかった + not active → releaseClaim

- [x] 7.18a scheduleRetry() 実装（continuation / exponential 分岐）
- [x] 7.18b handleRetryFired() 実装
- [x] 7.18c Worker Exit ハンドラで normal/abnormal 分岐
- [x] 7.18d releaseClaim() 実装（claimed, running, retryAttempts 全削除 + completed に追加）
- [x] 7.18e テスト: normal exit → 1秒後に continuation retry 発火
- [x] 7.18f テスト: failed exit → 10秒 backoff
- [x] 7.18g テスト: 2回目の failed → 20秒 backoff
- [x] 7.18h テスト: backoff cap（max_retry_backoff_ms で頭打ち）
- [x] 7.18i テスト: retry fired + task missing → claim released

#### 7.19 Stall Detection（SPEC §8.5 Part A）

reconcile() の Part A として実装。

```
reconcileStalls():
  if stall_timeout_ms <= 0 → skip（SPEC: disabled）
  for each running entry:
    lastActivity = liveSession.lastAgentTimestamp ?? startedAt
    elapsed = now - lastActivity
    if elapsed > stall_timeout_ms:
      cancel worker
      runAttempt.phase = "stalled"
      scheduleRetry(isContinuation=false)
```

- [x] 7.19a reconcileStalls() 実装
- [x] 7.19b reconcile() に Part A として統合
- [x] 7.19c テスト: stall_timeout_ms 超過 → worker 停止 + retry
- [x] 7.19d テスト: stall_timeout_ms <= 0 → stall detection 無効

#### 7.20 Tracker State Refresh（SPEC §8.5 Part B 適応）

SPEC は Linear API で running タスクの状態をリフレッシュ。
このプロジェクトでは task markdown ファイルを再読み込みすることで同等機能を実現。

```
reconcileTrackerStates():
  for each running entry:
    currentTask = taskManager.readTask(taskId)
    if not found → terminate without cleanup, releaseClaim
    if terminal state → terminate + clean workspace, releaseClaim
    if not in active_states → terminate without cleanup, releaseClaim
    if still active → update in-memory snapshot
    on error → keep worker, try next tick（SPEC: resilient）
```

- [x] 7.20a reconcileTrackerStates() 実装
- [x] 7.20b reconcile() に Part B として統合
- [x] 7.20c テスト: task が done → worker 停止 + workspace 削除
- [x] 7.20d テスト: task 消失 → worker 停止、workspace は残す
- [x] 7.20e テスト: readTask 失敗 → worker 継続

#### 7.21 Startup Terminal Cleanup（SPEC §8.6）

```
start():
  1. startupTerminalCleanup()  ← 追加
  2. tick()                     ← 即座に1回実行
  3. setInterval(tick, interval_ms)
```

```
startupTerminalCleanup():
  allTasks = taskManager.listTasks()
  for task where isTerminalState(task.state):
    workspaceManager.removeWorkspace(task)  // 失敗は log + continue
  on fetch error → log warning, continue startup
```

- [x] 7.21a startupTerminalCleanup() 実装
- [x] 7.21b start() の先頭で呼び出し
- [x] 7.21c テスト: done タスクの workspace が削除される
- [x] 7.21d テスト: listTasks 失敗 → 起動は継続

#### 7.22 Live Session 更新 — エージェントイベント反映

consumeAgentEvents() 内で Live Session のフィールドをリアルタイム更新。

```
updateLiveSession(taskId, event):
  ls.lastAgentEvent = event.type
  ls.lastAgentTimestamp = event.timestamp
  if event.type === "log":
    ls.lastAgentMessage = message.slice(0, 200)
  if event.type === "token-usage":
    // SPEC §13.5: prefer absolute thread totals, track deltas to avoid double-counting
    ls.lastReported{Input,Output,Total}Tokens = ls.{input,output,total}Tokens
    ls.{input,output,total}Tokens += delta
```

- [x] 7.22a updateLiveSession() 実装
- [x] 7.22b consumeAgentEvents() から呼び出し
- [x] 7.22c テスト: log イベント → lastAgentMessage 更新
- [x] 7.22d テスト: token-usage → トークンカウンタ累積

---

### Phase 6: RuntimeSnapshot / API 対応

#### 7.23 getSnapshot() 拡張

completed セット、codexTotals、codexRateLimits を含める。

- [x] 7.23a getSnapshot() に completed, codexTotals, codexRateLimits 追加
- [x] 7.23b api.ts: GET /api/v1/state の応答に新フィールド反映
- [x] 7.23c テスト: snapshot に全フィールド含まれることを確認

---

### Phase 7: 既存テスト修正 + 新テスト

型変更により既存テストが壊れるため、修正が必要。

- [x] 7.24a shared: RetryEntry 型変更に伴うテスト修正
- [x] 7.24b shared: RunningEntry 型変更に伴うテスト修正
- [x] 7.24c shared: WorkflowConfig 型変更に伴うテスト修正
- [x] 7.24d shared: RuntimeSnapshot 型変更に伴うテスト修正
- [x] 7.24e server: orchestrator.test.ts の全面修正
- [x] 7.24f server: api.test.ts の snapshot 型修正
- [x] 7.24g server: ws-server.test.ts の heartbeat 型修正
- [x] 7.24h 全テスト通過確認（pnpm -r test）

---

### 実装順序（依存グラフ）

```
Step 1: 型定義（shared） — 7.1〜7.8
  全ての後続ステップの基盤。並列化不可。
  ├── 7.1 run-attempt.ts（新規、独立）
  ├── 7.2 LiveSession（agent-runner.ts 変更）
  ├── 7.3 orchestration-state.ts（新規、独立）
  ├── 7.4 RetryEntry 拡張（runtime-snapshot.ts）← 7.3 依存
  ├── 7.5 RunningEntry 拡張（runtime-snapshot.ts）← 7.1, 7.2 依存
  ├── 7.6 WorkflowConfig 拡張（workflow-config.ts）
  ├── 7.7 RuntimeSnapshot 拡張 ← 7.3, 7.4, 7.5 依存
  └── 7.8 index.ts re-export ← 全て依存

Step 2: エラーモデル（server） — 7.9
  型定義完了後すぐに着手可能。独立。

Step 3: ワークスペース + エージェントランナー — 7.10〜7.12
  Step 1 完了後。7.10, 7.11, 7.12 は並列可能。

Step 4: オーケストレーター — 7.13〜7.22（最大の変更、順序重要）
  Step 1, 2, 3 全て完了後に着手。
  推奨順序:
  7.15 → 7.16 → 7.17（ソート + スロット + ブロッカー = dispatch 系）
  7.18 → 7.19（リトライ + stall = retry 系）
  7.20 → 7.21（reconcile + startup cleanup）
  7.13 → 7.14 → 7.22（tick 再設計 + workerAttempt + liveSession）

Step 5: API + Snapshot — 7.23
  Step 4 完了後。

Step 6: テスト修正 — 7.24
  全変更完了後。
```

### 影響範囲

| ファイル | 変更種別 | 影響度 |
|---|---|---|
| shared/src/run-attempt.ts | 新規 | 低 |
| shared/src/orchestration-state.ts | 新規 | 低 |
| shared/src/agent-runner.ts | 変更 | 中（LiveSession 追加） |
| shared/src/workflow-config.ts | 変更 | 中（codex/agent 拡張） |
| shared/src/runtime-snapshot.ts | 変更 | 高（RetryEntry/RunningEntry 変更） |
| shared/src/task-state.ts | 変更なし | — |
| shared/src/index.ts | 変更 | 低（re-export） |
| server/src/errors.ts | 新規 | 低 |
| **server/src/orchestrator.ts** | **大幅変更** | **最高** |
| server/src/base-agent-runner.ts | 変更 | 中 |
| server/src/claude-code-runner.ts | 変更 | 中 |
| server/src/codex-runner.ts | 変更 | 中 |
| server/src/workspace-manager.ts | 変更なし | — |
| server/src/api.ts | 変更 | 低 |
| web-app/src/store.ts | 変更 | 低 |
| ui/src/Dashboard.tsx | 変更 | 低 |

### SPEC 準拠度予測（完了後）

| SPEC セクション | 現在 | 完了後 |
|---|---|---|
| §4 Domain Model | 60% | 90% |
| §7 State Machine | 60% | 95% |
| §8 Polling/Scheduling/Reconciliation | 50% | 90% |
| §9 Workspace Management | 75% | 85% |
| §10 Agent Runner Protocol | 30% | 70% |
| §13 Observability | 80% | 90% |
| §14 Failure Model | 50% | 85% |
| 全体 | 55-60% | **85-90%** |

§10 が 70% に留まる理由: Codex app-server JSON-RPC プロトコル自体は実装せず、
Claude Code CLI / OpenAI API を維持するため。ただし SPEC の精神（タイムアウト、
approval policy、Live Session tracking、multi-turn）は完全に踏襲する。

---

## 判断基準

- 迷ったら research.md に従う
- research.md にもなければ最小構成で作り、TODO コメントを残す
- 外部サービス連携はモックで進める
- TDD: テストを先に書き、Red → Green → Refactor のサイクルを守る
- shared パッケージの型を正本とし、server / ui 双方がそれを参照する
- 各パッケージは独立してビルド・テスト可能にする
- コミットは Conventional Commits 形式
