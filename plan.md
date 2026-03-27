# Symphony 実装計画

## 概要

Symphony は個人向けアンビエントコーディングオーケストレーター（TypeScript 実装）。
SPEC.md inspired fork として、inbox.txt トラッカー + トリアージ層 + 分散ワーカーを追加し、Obsidian Vault を正本とするイベントドリブン型の自律システムを構築する。

## Step 1: shared パッケージ

型定義・バリデーション・プロトコル定義を `packages/shared/src/` に集約する。
server / ui 双方がこのパッケージを正本として参照する。

- [ ] 1.1 TaskState 型 + zod スキーマ
  - ファイル: `packages/shared/src/task-state.ts`
  - 状態遷移モデル: `pending_triage` → `awaiting_decision` → `unclaimed` → `claimed` → `running` → `review` → `done`
  - terminal states: `done`, `cancelled`
  - retry 遷移: `running` → `retry_queued` → `claimed`
  - `TaskState` union type + `taskStateSchema` (zod enum)
  - 状態遷移バリデーション関数: `isValidTransition(from, to): boolean`
  - テスト: `packages/shared/src/__tests__/task-state.test.ts`

- [ ] 1.2 InboxEntry 型 + パーサー
  - ファイル: `packages/shared/src/inbox-entry.ts`
  - inbox.txt の1行をパースした構造体
  - フィールド: `description`, `repo?`, `host?`, `mode? ("ai" | "human")`, `tags: string[]`
  - タグ解析: `@repo:<name>`, `@on:<host>`, `@ai`, `@human`
  - `parseInboxLine(line: string): InboxEntry` 関数
  - `inboxEntrySchema` (zod object)
  - テスト: `packages/shared/src/__tests__/inbox-entry.test.ts`

- [ ] 1.3 TaskMarkdown 型 + zod スキーマ
  - ファイル: `packages/shared/src/task-markdown.ts`
  - task markdown の frontmatter に対応する型
  - フィールド: `id`, `source_line`, `state: TaskState`, `mode: "ai" | "human"`, `repo`, `host`, `agent`, `priority`, `created_at`, `updated_at`, `workspace`, `branch`, `blocked_by: string[]`, `retry_count`, `lease_token: string | null`
  - `taskMarkdownSchema` (zod object)
  - テスト: `packages/shared/src/__tests__/task-markdown.test.ts`

- [ ] 1.4 AgentRunner インターフェース
  - ファイル: `packages/shared/src/agent-runner.ts`
  - `AgentSession` 型: `{ sessionId, threadId, turnId, workspacePath, taskId }`
  - `AgentEvent` 型: `{ type, timestamp, payload }` (union: log, status-change, token-usage, error)
  - `AgentStatus` 型: `"running" | "completed" | "failed"`
  - `TokenUsage` 型: `{ input, output, total }`
  - `AgentRunner` インターフェース:
    - `initialize(workspace: string, task: TaskMarkdown): Promise<AgentSession>`
    - `run(session: AgentSession, prompt: string): AsyncIterableIterator<AgentEvent>`
    - `cancel(session: AgentSession): Promise<void>`
    - `getStatus(session: AgentSession): Promise<AgentStatus>`
    - `getTokenUsage(session: AgentSession): Promise<TokenUsage>`
  - テスト: 型のみのため、コンパイルチェックで十分

- [ ] 1.5 WorkflowConfig 型 + zod スキーマ
  - ファイル: `packages/shared/src/workflow-config.ts`
  - WORKFLOW.md frontmatter に対応するスキーマ
  - `tracker`: `{ kind: string, active_states: string[], terminal_states: string[] }`
  - `polling`: `{ interval_ms: number }` (default: 5000)
  - `workspace`: `{ root: string }` (default: `~/symphony-workspaces/`)
  - `hooks`: `{ after_create?, before_run?, after_run?, before_remove?, timeout_ms? }`
  - `agent`: `{ max_concurrent_agents: number, max_retry_backoff_ms: number }`
  - `workflowConfigSchema` (zod object with defaults)
  - `WorkflowDefinition` 型: `{ config: WorkflowConfig, prompt_template: string }`
  - テスト: `packages/shared/src/__tests__/workflow-config.test.ts`

- [ ] 1.6 WebSocket イベント型
  - ファイル: `packages/shared/src/ws-events.ts`
  - サーバー → クライアント:
    - `TaskStatusUpdate`: `{ type: "task-status-update", taskId, oldState, newState, timestamp }`
    - `AgentLogStream`: `{ type: "agent-log-stream", taskId, sessionId, message, timestamp }`
    - `NeedsDecision`: `{ type: "needs-decision", taskId, inboxEntry, triageResult, timestamp }`
    - `HeartbeatSummary`: `{ type: "heartbeat-summary", runningTasks, pendingTriage, timestamp }`
    - `Escalation`: `{ type: "escalation", taskId, reason, severity, timestamp }`
  - `ServerEvent` union type + 各 zod スキーマ
  - テスト: `packages/shared/src/__tests__/ws-events.test.ts`

- [ ] 1.7 REST API 型（リクエスト / レスポンス）
  - ファイル: `packages/shared/src/api-types.ts`
  - `GET /api/v1/state` → `RuntimeSnapshot` (レスポンス)
  - `GET /api/v1/tasks` → `TaskListResponse`: `{ tasks: TaskMarkdown[] }`
  - `POST /api/v1/tasks/:id/approve` → `ApproveRequest`: `{ mode?: "ai" }` / `ApproveResponse`
  - `POST /api/v1/tasks/:id/reject` → `RejectRequest`: `{ mode?: "human" }` / `RejectResponse`
  - `POST /api/v1/tasks/:id/hold` → `HoldResponse`
  - `POST /api/v1/refresh` → `RefreshResponse`
  - 各リクエスト/レスポンスの zod スキーマ
  - テスト: `packages/shared/src/__tests__/api-types.test.ts`

- [ ] 1.8 RuntimeSnapshot 型（ダッシュボード用）
  - ファイル: `packages/shared/src/runtime-snapshot.ts`
  - SPEC.md の Orchestrator Runtime State を参考に構成
  - `RuntimeSnapshot`:
    - `pollIntervalMs`, `maxConcurrentAgents`
    - `running: Record<string, RunningEntry>` (taskId → { task, session, startedAt })
    - `claimed: string[]` (taskId[])
    - `retryAttempts: Record<string, RetryEntry>`
    - `pendingTriage: InboxEntry[]`
    - `awaitingDecision: TriageResult[]`
    - `tokenTotals: TokenUsage`
    - `timestamp: string`
  - `RunningEntry`, `RetryEntry`, `TriageResult` 補助型
  - `runtimeSnapshotSchema` (zod object)
  - テスト: `packages/shared/src/__tests__/runtime-snapshot.test.ts`

## Step 2: server パッケージ

コアロジックを `packages/server/src/` に実装する。TDD でテストを先に書く。

- [ ] 2.1 InboxParser
  - ファイル: `packages/server/src/inbox-parser.ts`
  - inbox.txt 全体を読み込み、行ごとに `parseInboxLine()` (shared) を適用
  - 空行・コメント行（`#` 始まり）のスキップ
  - 処理済み行の検出（行頭 `✓` or `x` マーク）
  - `parseInbox(content: string): InboxEntry[]`
  - `markLineAsProcessed(content: string, lineIndex: number): string`
  - テスト: `packages/server/src/__tests__/inbox-parser.test.ts`

- [ ] 2.2 TaskMarkdownManager
  - ファイル: `packages/server/src/task-markdown-manager.ts`
  - task markdown ファイルの読み書き（YAML frontmatter + body）
  - `readTask(filePath: string): Promise<TaskMarkdown>`
  - `writeTask(filePath: string, task: TaskMarkdown, body?: string): Promise<void>`
  - `updateTaskState(filePath: string, newState: TaskState): Promise<void>`
  - `listTasks(dir: string): Promise<TaskMarkdown[]>`
  - `createTaskFromInboxEntry(entry: InboxEntry, tasksDir: string): Promise<TaskMarkdown>`
  - frontmatter パース: js-yaml 使用
  - ID 生成: nanoid (short ID)
  - テスト: `packages/server/src/__tests__/task-markdown-manager.test.ts`

- [ ] 2.3 WorkflowLoader（WORKFLOW.md パース + 動的リロード）
  - ファイル: `packages/server/src/workflow-loader.ts`
  - WORKFLOW.md を読み込み、YAML frontmatter と Markdown body を分離
  - frontmatter を `workflowConfigSchema` でバリデーション
  - body を liquidjs テンプレートとしてコンパイル
  - `loadWorkflow(filePath: string): Promise<WorkflowDefinition>`
  - `renderPrompt(template: string, context: Record<string, unknown>): Promise<string>`
  - chokidar でファイル変更を監視し、変更時にリロード + バリデーション
  - `WorkflowWatcher` クラス: `start()`, `stop()`, `onReload(callback)`
  - preflight validation: 起動時にスキーマ検証 + テンプレート構文チェック
  - テスト: `packages/server/src/__tests__/workflow-loader.test.ts`

- [ ] 2.4 WorkspaceManager
  - ファイル: `packages/server/src/workspace-manager.ts`
  - workspace ディレクトリの作成・管理
  - `createWorkspace(task: TaskMarkdown): Promise<{ path: string, branch: string }>`
    - `~/symphony-workspaces/<repo>/task-<id>` ディレクトリ作成
    - `ghq list` で既存リポジトリ確認 → `ghq get` で取得
    - `git worktree add` でタスク用ワークスペース作成
  - `removeWorkspace(task: TaskMarkdown): Promise<void>` (worktree remove + branch 削除)
  - hook 実行: `after_create`, `before_remove` を child_process で実行（timeout 付き）
  - `runHook(hookScript: string, cwd: string, timeoutMs: number): Promise<void>`
  - テスト: `packages/server/src/__tests__/workspace-manager.test.ts`

- [ ] 2.5 AmbientMonitor（chokidar）
  - ファイル: `packages/server/src/ambient-monitor.ts`
  - inbox.txt のファイル変更を chokidar で監視
  - `AmbientMonitor` クラス:
    - `constructor(inboxPath: string)`
    - `start(): void`
    - `stop(): void`
    - `onNewEntries(callback: (entries: InboxEntry[]) => void): void`
  - 差分検出: 前回読み込み時の行数を記憶し、新規追加行のみを検出
  - debounce: 短時間の連続変更をまとめる（300ms）
  - テスト: `packages/server/src/__tests__/ambient-monitor.test.ts`

- [ ] 2.6 TriageEngine（モック）
  - ファイル: `packages/server/src/triage-engine.ts`
  - InboxEntry を受け取り、AI/人間の分類を提案
  - `TriageResult` 型: `{ entry: InboxEntry, suggestion: "ai" | "human", confidence: "high" | "medium" | "low", reason: string }`
  - `TriageEngine` クラス:
    - `analyze(entry: InboxEntry): Promise<TriageResult>`
  - モック実装: `@ai` タグ → AI確定, `@human` タグ → 人間確定, それ以外 → ルールベース（キーワードマッチ）
  - TODO コメント: 将来的に LLM API を呼び出す実装に差し替え
  - テスト: `packages/server/src/__tests__/triage-engine.test.ts`

- [ ] 2.7 Orchestrator（ステートマシン + ポーリングループ）
  - ファイル: `packages/server/src/orchestrator.ts`
  - SPEC.md のポーリングループを参考に実装
  - ポーリングサイクル: `reconcile` → `validate` → `fetch` → `sort` → `dispatch` → `notify`
  - `Orchestrator` クラス:
    - `constructor(deps: { monitor, triage, taskManager, workspaceManager, agentRunner, config })`
    - `start(): void` (ポーリングループ開始)
    - `stop(): void`
    - `getSnapshot(): RuntimeSnapshot`
    - `handleTriageDecision(taskId: string, decision: "approve" | "reject" | "hold"): Promise<void>`
  - 並行実行数制御: `max_concurrent_agents` に基づく
  - リトライ: exponential backoff (`max_retry_backoff_ms`)
  - 状態遷移: `TaskState` の遷移バリデーション付き
  - イベント発行: WebSocket イベントの emit
  - テスト: `packages/server/src/__tests__/orchestrator.test.ts`

- [ ] 2.8 AgentRunner（モック実装）
  - ファイル: `packages/server/src/agent-runner-mock.ts`
  - `AgentRunner` インターフェースのモック実装
  - `MockAgentRunner implements AgentRunner`:
    - `initialize()`: セッション ID 生成、ログ出力
    - `run()`: 一定時間待機後に完了イベントを yield（AsyncGenerator）
    - `cancel()`: セッション状態を failed に
    - `getStatus()`: インメモリ状態を返却
    - `getTokenUsage()`: 固定値を返却
  - TODO コメント: `ClaudeCodeRunner`, `CodexRunner` の実装場所を示す
  - テスト: `packages/server/src/__tests__/agent-runner-mock.test.ts`

- [ ] 2.9 Hono REST API
  - ファイル: `packages/server/src/api.ts`
  - Hono アプリケーション定義
  - エンドポイント:
    - `GET /api/v1/state` → `orchestrator.getSnapshot()`
    - `GET /api/v1/tasks` → `taskManager.listTasks()`
    - `POST /api/v1/tasks/:id/approve` → `orchestrator.handleTriageDecision(id, "approve")`
    - `POST /api/v1/tasks/:id/reject` → `orchestrator.handleTriageDecision(id, "reject")`
    - `POST /api/v1/tasks/:id/hold` → `orchestrator.handleTriageDecision(id, "hold")`
    - `POST /api/v1/refresh` → `orchestrator.refresh()`
  - zod バリデーション middleware（リクエストボディ）
  - エラーハンドリング: 統一エラーレスポンス形式
  - テスト: `packages/server/src/__tests__/api.test.ts`

- [ ] 2.10 WebSocket サーバー
  - ファイル: `packages/server/src/ws-server.ts`
  - `ws` ライブラリで WebSocket サーバーを構築
  - `WsServer` クラス:
    - `constructor(server: http.Server)`
    - `broadcast(event: ServerEvent): void`
    - `getConnectionCount(): number`
  - Orchestrator のイベントを subscribe し、接続中の全クライアントに broadcast
  - heartbeat: 30秒ごとに `heartbeat-summary` を送信
  - 接続管理: 切断検知、再接続対応
  - テスト: `packages/server/src/__tests__/ws-server.test.ts`

## Step 3: UI + web-app

React コンポーネントを `packages/ui/src/` に、Web アプリのエントリポイントを `packages/web-app/` に配置する。
persona.md のデザイン方針（sizu.me 基調 70% + nani.now 補助 20% + prizm.pw 点描 10%）に準拠する。

- [ ] 3.1 共有 React コンポーネント（Dashboard, TriageView, TaskList）
  - ディレクトリ: `packages/ui/src/`
  - `Dashboard.tsx`: 全体サマリー（「問題なし」or「要対応 N件」）、実行中タスク数、Progressive Disclosure
  - `TriageView.tsx`: トリアージカード一覧、ピル型ボタン（[A] 承認 / [R] 却下 / [P] 保留）、Space で詳細展開
  - `TaskList.tsx`: タスク一覧、状態フィルター、ドリルダウン対応
  - `TaskCard.tsx`: 個別タスクカード（白背景、角丸 16-20px、薄い影）
  - `Button.tsx`: アウトラインボタン（通常）、ピル型 CTA ボタン、トリアージ選択ボタン
  - `Layout.tsx`: サイドバー + メインコンテンツ（MacBook）、シングルカラム（スマホ）
  - カラーパレット: Tailwind CSS のカスタムテーマとして `tailwind.config.ts` に定義
  - Vim ライクキーボードショートカット: `useKeyboardNavigation` フック
  - テスト: `packages/ui/src/__tests__/` 以下に各コンポーネントのテスト

- [ ] 3.2 web-app エントリポイント（Vite + React）
  - ディレクトリ: `packages/web-app/`
  - `packages/web-app/index.html`: エントリ HTML
  - `packages/web-app/src/main.tsx`: React マウント
  - `packages/web-app/src/App.tsx`: ルーティング（Dashboard / Triage / TaskDetail）
  - `packages/web-app/vite.config.ts`: Vite 設定（packages/ui を alias で参照）
  - `packages/web-app/tailwind.config.ts`: Tailwind 設定（packages/ui のテーマを継承）
  - レスポンシブ対応: MacBook（サイドバー付き）/ スマホ（シングルカラム）

- [ ] 3.3 WebSocket クライアント + zustand ストア
  - ファイル: `packages/ui/src/store.ts`
  - zustand ストア:
    - `tasks: TaskMarkdown[]`
    - `snapshot: RuntimeSnapshot | null`
    - `triageQueue: TriageResult[]`
    - `wsConnected: boolean`
  - WebSocket クライアント: `packages/ui/src/ws-client.ts`
    - サーバーに接続し、`ServerEvent` を受信して zustand ストアを更新
    - 自動再接続（exponential backoff）
  - REST API クライアント: `packages/ui/src/api-client.ts`
    - `fetchState()`, `fetchTasks()`, `approveTask()`, `rejectTask()`, `holdTask()`, `refresh()`

## Step 4: electron-app（最小構成）

- [ ] 4.1 Electron wrapper（placeholder）
  - ディレクトリ: `packages/electron-app/`
  - `packages/electron-app/src/main.ts`: Electron メインプロセス（TODO: Tray, グローバルショートカット, ネイティブ通知）
  - `packages/electron-app/src/preload.ts`: preload スクリプト（placeholder）
  - `packages/electron-app/index.html`: packages/ui の React コンポーネントを読み込む
  - TODO コメント: Worker（MacBook 用タスク実行）、Syncthing 連携

## 判断基準

- 迷ったら research.md に従う
- research.md にもなければ最小構成で作り、TODO コメントを残す
- 外部サービス連携はモックで進める
- TDD: テストを先に書き、Red → Green → Refactor のサイクルを守る
- shared パッケージの型を正本とし、server / ui 双方がそれを参照する
- 各パッケージは独立してビルド・テスト可能にする
- コミットは Conventional Commits 形式
