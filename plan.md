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

- [ ] 5.9 better-sqlite3 依存追加
  - `pnpm add better-sqlite3 -F @symphony/server`
  - `pnpm add -D @types/better-sqlite3 -F @symphony/server`

- [ ] 5.10 MemoryStore インターフェース定義
  - ファイル: `packages/shared/src/memory.ts`
  - `MemoryEntry { key, value, repo?, tags?, createdAt, updatedAt }`
  - `MemoryStore` インターフェース: save, get, delete, list, toMarkdown

- [ ] 5.11 SqliteMemoryStore 実装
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

## 設計判断

- メモリストレージはハイブリッド: 裏方 (memory, sessions, metrics) = SQLite、ユーザー向け (tasks, workflow, inbox) = Markdown
- SQLite DB パス: `~/.symphony/symphony.db`
- 外部 API のレスポンス型は server 内に配置 (shared は Symphony 内部プロトコルのみ)
- OpenAI Triage は fetch 直接 (SDK 非依存で軽量に)
- Heartbeat は拡張するがトラフィック量に注意

## 判断基準

- 迷ったら research.md に従う
- research.md にもなければ最小構成で作り、TODO コメントを残す
- 外部サービス連携はモックで進める
- TDD: テストを先に書き、Red → Green → Refactor のサイクルを守る
- shared パッケージの型を正本とし、server / ui 双方がそれを参照する
- 各パッケージは独立してビルド・テスト可能にする
- コミットは Conventional Commits 形式
