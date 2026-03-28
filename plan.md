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

## 判断基準

- 迷ったら research.md に従う
- research.md にもなければ最小構成で作り、TODO コメントを残す
- 外部サービス連携はモックで進める
- TDD: テストを先に書き、Red → Green → Refactor のサイクルを守る
- shared パッケージの型を正本とし、server / ui 双方がそれを参照する
- 各パッケージは独立してビルド・テスト可能にする
- コミットは Conventional Commits 形式
