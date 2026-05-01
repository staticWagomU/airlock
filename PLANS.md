# PLANS: 分散ワーカー & リースモデル実装

2026-05-02 現在、このファイルは実装計画の履歴として扱う。WorkerRegistry / LeaseManager /
Worker WebSocket / WorkerClient / Reconciliation / Worker API は実装済み。Electron Worker モードと
Worker ダッシュボード UI は `ambient-agent-runtime-spec.md` の中核要求ではないため、現 TODO から除外する。

## 目的

現在の単一マシンモデル（Orchestrator + Worker 同一プロセス）を、research.md に記載された分散ワーカーモデル（Desktop = Orchestrator、MacBook = リモートワーカー）に拡張する。

リースモデルにより、タスク割当の二重実行防止・障害時の自動回収・ワーカーの動的追加/離脱を実現する。

## 現状分析

### 実装済み（そのまま活用できる基盤）

| 基盤 | 場所 | 状態 |
|---|---|---|
| `lease_token: string \| null` フィールド | `shared/src/task-markdown.ts:19` | 型定義済み。LeaseManager で運用 |
| `host` フィールド（InboxEntry & TaskMarkdown） | `shared/src/inbox-entry.ts`, `task-markdown.ts:10` | パース済み。host routing 実装済み |
| `@on:` タグパース | `server/src/inbox-parser.ts` | 完全動作 |
| AgentRunner インターフェース | `shared/src/agent-runner.ts` | Mock/ClaudeCode/Codex 実装済み |
| WebSocket broadcast | `server/src/ws-server.ts` | 5 種類の ServerEvent 配信済み |
| HeartbeatSummary | `shared/src/ws-events.ts` | 30 秒間隔で配信済み |
| 設定ホットリロード | `server/src/orchestrator.ts` updateConfig | WORKFLOW.md 変更検知済み |
| claimed/running 管理 | `server/src/orchestrator.ts` | Set/Map によるインメモリ管理 |
| タスク選択 & ソート | `server/src/task-selector.ts` | 純粋関数として抽出済み |

### 計画時の gap 項目（現在は実装済みまたはスコープ外）

| 機能 | 説明 |
|---|---|
| WorkerRegistry | 実装済み。ワーカーの登録・ヘルスチェック・離脱管理 |
| LeaseManager | 実装済み。トークン発行・TTL 管理・自動回収 |
| ホストルーティング | 実装済み。`@on:` タグに基づくワーカー振り分け |
| Worker WebSocket プロトコル | 実装済み。`worker-register`, `task-assign`, `worker-heartbeat` メッセージ |
| RemoteAgentRunner | 実装済み。リモートワーカーへのタスク委譲 |
| Worker クライアント | 実装済み。MacBook 側で AgentRunner を実行するプロセス |
| Orchestrator dispatch 拡張 | 実装済み。ローカル/リモート振り分けロジック |

---

## Phase 0: タスクロック基盤（前提条件）

> MEMORY.md 記載: 「reconciliation, retry, worker need task locking before extraction」

### 目的

分散環境では複数ワーカーからの同時操作が発生するため、タスク状態遷移のアトミック性を保証する仕組みが必要。

### 0-1. TaskLock インターフェース定義

**ファイル**: `packages/shared/src/task-lock.ts`（新規）

```typescript
interface TaskLock {
  acquire(taskId: string, holder: string, ttlMs: number): boolean;
  release(taskId: string, holder: string): boolean;
  isHeld(taskId: string): boolean;
  holder(taskId: string): string | null;
  refresh(taskId: string, holder: string, ttlMs: number): boolean;
}
```

- `holder` = workerId or "orchestrator"
- TTL 付きで、保持者がクラッシュしても自動解放される

### 0-2. InMemoryTaskLock 実装

**ファイル**: `packages/server/src/task-lock.ts`（新規）

- `Map<taskId, { holder, expiresAt }>` による実装
- `acquire`: 未保持 or 期限切れなら取得成功
- `release`: holder が一致する場合のみ解放
- `refresh`: holder が一致する場合のみ TTL 延長
- 将来的に SQLite ベースの実装に差し替え可能

### 0-3. Orchestrator に TaskLock を注入

- `releaseClaim()` / `dispatch()` / `reconcile()` でロックを使用
- 既存の `claimed` Set との整合性を保つ

### テスト

- ロック取得/解放/TTL 失効の基本テスト
- 異なる holder による二重取得の拒否テスト
- Orchestrator の dispatch がロック取得後にのみ進むテスト

---

## Phase 1: WorkerRegistry & リースマネージャー（サーバーサイド）

### 目的

ワーカーの登録・監視・リース管理をサーバー側に実装する。

### 1-1. Worker 型定義

**ファイル**: `packages/shared/src/worker.ts`（新規）

```typescript
interface WorkerInfo {
  workerId: string;           // ユニーク ID（UUID）
  hostname: string;           // "desktop" | "macbook" | カスタム名
  capabilities: string[];     // ["claude-code", "codex"] 等
  maxConcurrent: number;      // このワーカーの並行上限
  registeredAt: string;       // ISO 8601
  lastHeartbeatAt: string;    // ISO 8601
  status: WorkerStatus;
}

type WorkerStatus = "active" | "draining" | "disconnected";

interface LeaseInfo {
  leaseToken: string;         // UUID
  taskId: string;
  workerId: string;
  issuedAt: string;           // ISO 8601
  expiresAt: string;          // ISO 8601
  ttlMs: number;              // デフォルト: 300000 (5分)
}
```

### 1-2. WorkerRegistry 実装

**ファイル**: `packages/server/src/worker-registry.ts`（新規）

```typescript
class WorkerRegistry {
  register(info: WorkerRegistration): WorkerInfo;
  deregister(workerId: string): void;
  heartbeat(workerId: string): boolean;      // lastHeartbeatAt 更新
  getWorker(workerId: string): WorkerInfo | null;
  getActiveWorkers(): WorkerInfo[];
  getWorkersForHost(hostname: string): WorkerInfo[];

  // ヘルスチェック（ポーリングで呼ばれる）
  detectDisconnected(timeoutMs: number): WorkerInfo[];
}
```

- `Map<workerId, WorkerInfo>` で管理
- `detectDisconnected()`: `lastHeartbeatAt` が `timeoutMs` 超過 → status を `disconnected` に変更
- Orchestrator の `tick()` 内で定期呼び出し

### 1-3. LeaseManager 実装

**ファイル**: `packages/server/src/lease-manager.ts`（新規）

```typescript
class LeaseManager {
  issue(taskId: string, workerId: string, ttlMs?: number): LeaseInfo;
  renew(leaseToken: string, ttlMs?: number): boolean;
  revoke(leaseToken: string): boolean;
  validate(leaseToken: string, taskId: string): boolean;
  getByTask(taskId: string): LeaseInfo | null;
  getByWorker(workerId: string): LeaseInfo[];

  // 期限切れリース回収（Orchestrator から呼ばれる）
  collectExpired(): LeaseInfo[];
}
```

- `Map<leaseToken, LeaseInfo>` + `Map<taskId, leaseToken>` の双方向インデックス
- `issue()`: トークン生成 + TaskMarkdown の `lease_token` フィールド更新
- `collectExpired()`: 期限切れリースを返却 → Orchestrator がタスク回収 & リトライ判断
- `validate()`: ワーカーからの結果報告時にトークンの正当性を検証

### 1-4. WORKFLOW.md への設定追加

```yaml
worker:
  heartbeat_interval_ms: 30000    # ワーカー heartbeat 間隔
  heartbeat_timeout_ms: 90000     # この間 heartbeat なし → disconnected
  lease_ttl_ms: 300000            # リースのデフォルト TTL (5分)
  lease_renewal_margin_ms: 60000  # TTL 残りこの値以下で自動更新
```

### テスト

- WorkerRegistry: 登録/解除/heartbeat 更新/disconnect 検出
- LeaseManager: 発行/更新/失効/回収/二重発行拒否
- リース期限切れ → タスク回収フロー

---

## Phase 2: Worker WebSocket プロトコル

### 目的

ワーカーと Orchestrator 間の双方向通信プロトコルを定義・実装する。

### 2-1. メッセージ型定義

**ファイル**: `packages/shared/src/worker-protocol.ts`（新規）

```typescript
// ワーカー → サーバー
type WorkerMessage =
  | WorkerRegister
  | WorkerHeartbeat
  | WorkerTaskComplete
  | WorkerTaskFailed
  | WorkerTaskProgress;

interface WorkerRegister {
  type: "worker-register";
  hostname: string;
  capabilities: string[];
  maxConcurrent: number;
}

interface WorkerHeartbeat {
  type: "worker-heartbeat";
  workerId: string;
  leaseTokens: string[];       // 保持中のリーストークン一覧
  runningTaskIds: string[];
  tokenUsage?: TokenUsage;
}

interface WorkerTaskComplete {
  type: "worker-task-complete";
  leaseToken: string;
  taskId: string;
  result: "succeeded" | "failed";
  tokenUsage: TokenUsage;
  message?: string;
}

interface WorkerTaskFailed {
  type: "worker-task-failed";
  leaseToken: string;
  taskId: string;
  error: string;
  phase: RunAttemptPhase;
}

interface WorkerTaskProgress {
  type: "worker-task-progress";
  leaseToken: string;
  taskId: string;
  message: string;
  tokenUsage?: TokenUsage;
}

// サーバー → ワーカー
type OrchestratorMessage =
  | WorkerRegistered
  | TaskAssign
  | TaskCancel
  | LeaseRevoked;

interface WorkerRegistered {
  type: "worker-registered";
  workerId: string;
  config: WorkerConfig;        // heartbeat 間隔等
}

interface TaskAssign {
  type: "task-assign";
  task: TaskMarkdown;
  leaseToken: string;
  leaseTtlMs: number;
  prompt: string;              // ビルド済みプロンプト
  agentRunner: string;         // "claude-code" | "codex"
}

interface TaskCancel {
  type: "task-cancel";
  taskId: string;
  leaseToken: string;
  reason: string;
}

interface LeaseRevoked {
  type: "lease-revoked";
  leaseToken: string;
  taskId: string;
  reason: string;
}
```

### 2-2. WsServer のワーカー接続対応

**ファイル**: `packages/server/src/ws-server.ts`（既存を拡張）

- クライアント接続とワーカー接続を区別する
  - 接続時の最初のメッセージが `worker-register` → ワーカー接続
  - それ以外 → 既存のクライアント接続（UI 向け broadcast）
- ワーカー接続は `WorkerRegistry` に登録
- ワーカー切断時に `WorkerRegistry.deregister()` + リース回収

### 2-3. メッセージハンドラー

**ファイル**: `packages/server/src/worker-message-handler.ts`（新規）

```typescript
class WorkerMessageHandler {
  constructor(
    private registry: WorkerRegistry,
    private leaseManager: LeaseManager,
    private orchestrator: Orchestrator,
  ) {}

  handle(workerId: string, message: WorkerMessage): OrchestratorMessage | null;
}
```

- `worker-heartbeat` → リース更新 + WorkerRegistry.heartbeat()
- `worker-task-complete` → リース検証 → タスク状態遷移 (running → review/done)
- `worker-task-failed` → リース検証 → タスク状態遷移 (running → retry_queued/cancelled)
- `worker-task-progress` → agent-log-stream として UI にブロードキャスト

### テスト

- WebSocket 接続 → worker-register → worker-registered の往復
- heartbeat によるリース更新
- task-complete/task-failed のリース検証 & 状態遷移
- 不正な leaseToken での報告拒否
- 切断時のクリーンアップ

---

## Phase 3: ホストルーティング & ディスパッチ拡張

### 目的

タスクの `host` フィールドに基づいて、ローカル実行かリモートワーカーへの委譲かを判断する。

### 3-1. DispatchStrategy

**ファイル**: `packages/server/src/dispatch-strategy.ts`（新規）

```typescript
interface DispatchTarget {
  type: "local" | "remote";
  workerId?: string;           // remote の場合
}

function resolveDispatchTarget(
  task: TaskMarkdown,
  localHostname: string,
  registry: WorkerRegistry,
): DispatchTarget;
```

ルーティングロジック:
1. `task.host` が空 or `localHostname` と一致 → `{ type: "local" }`
2. `task.host` が指定されている → `registry.getWorkersForHost(task.host)` から選択
3. 該当ワーカーなし → タスクを `unclaimed` のまま残す（ワーカー接続待ち）
4. 該当ワーカーが `draining` → 次のアクティブワーカーを選択

### 3-2. Orchestrator.dispatch() の拡張

**ファイル**: `packages/server/src/orchestrator.ts`（既存を修正）

現在の `dispatch()`:
```
fetchCandidates → sortForDispatch → hasAvailableSlot → workerAttempt（ローカル実行）
```

拡張後:
```
fetchCandidates → sortForDispatch → hasAvailableSlot
  → resolveDispatchTarget
    → local:  workerAttempt（既存のローカル実行）
    → remote: remoteDispatch（リモートワーカーへ task-assign 送信）
```

### 3-3. remoteDispatch 実装

```typescript
private async remoteDispatch(task: TaskMarkdown, workerId: string): Promise<void> {
  // 1. LeaseManager.issue() でリーストークン発行
  // 2. TaskMarkdown の lease_token フィールド更新
  // 3. PromptBuilder でプロンプトビルド
  // 4. task-assign メッセージをワーカーに送信
  // 5. claimed Set & running Map に追加（リモート用 RunningEntry）
}
```

### 3-4. hasAvailableSlot のワーカー考慮

`task-selector.ts` の `hasAvailableSlot` を拡張:
- ローカル: 既存の `max_concurrent_agents` チェック
- リモート: ワーカーの `maxConcurrent` と現在のリース数を比較

### 3-5. 設定追加

```yaml
# WORKFLOW.md
worker:
  local_hostname: "desktop"    # このマシンのホスト名
```

CLI / 環境変数:
```
--hostname <name>              # AIRLOCK_HOSTNAME
```

### テスト

- `@on:desktop` → ローカル実行
- `@on:macbook` → リモートワーカーへ task-assign
- `@on:macbook` だがワーカー未接続 → unclaimed のまま
- ワーカーの maxConcurrent 超過 → 次のワーカーを探す or 待機
- host 未指定 → ローカル実行（デフォルト）

---

## Phase 4: リース回収 & リコンシリエーション拡張

### 目的

リモートワーカーの障害時にタスクを自動回収し、リトライまたは別ワーカーへの再割当を行う。

### 4-1. reconcile() のリース回収統合

**ファイル**: `packages/server/src/orchestrator.ts`（既存を修正）

`tick()` の reconcile フェーズに追加:

```
reconcile()
  ├── reconcileTrackerStates()        # 既存: 外部状態変更検知
  ├── reconcileStalls()               # 既存: スタール検出
  ├── reconcileWorkerHealth()         # 新規: ワーカー切断検出
  └── reconcileExpiredLeases()        # 新規: 期限切れリース回収
```

### 4-2. reconcileWorkerHealth()

```typescript
private reconcileWorkerHealth(): void {
  const disconnected = this.workerRegistry.detectDisconnected(
    this.config.worker.heartbeat_timeout_ms
  );
  for (const worker of disconnected) {
    // 1. このワーカーに割り当てられたリースを取得
    // 2. 各リースのタスクを回収
    // 3. retry_queued に遷移（リトライ上限内なら）or cancelled
    // 4. escalation イベントを UI に broadcast
  }
}
```

### 4-3. reconcileExpiredLeases()

```typescript
private reconcileExpiredLeases(): void {
  const expired = this.leaseManager.collectExpired();
  for (const lease of expired) {
    // 1. running Map から除去
    // 2. タスク状態を retry_queued に遷移
    // 3. lease-revoked メッセージをワーカーに送信（接続中なら）
    // 4. task-status-update を UI に broadcast
  }
}
```

### 4-4. ワーカー結果報告の検証強化

`worker-task-complete` 受信時:
1. `leaseManager.validate(leaseToken, taskId)` → 不正なら拒否
2. 有効なら状態遷移 & リース解放

古いリーストークンでの報告（回収後にワーカーが復旧した場合）:
- 拒否し、ワーカーに `lease-revoked` を返す

### テスト

- ワーカー切断 → heartbeat タイムアウト → タスク回収 → retry_queued
- リース期限切れ → タスク回収
- 回収後のワーカー復旧 → 古いトークンでの報告拒否
- リトライ上限超過 → cancelled
- 回収 → 別ワーカーへの再割当

---

## Phase 5: Worker クライアント（MacBook 側）

### 目的

MacBook 上で動作するワーカープロセスを実装する。Orchestrator に WebSocket 接続し、割り当てられたタスクをローカルの AgentRunner で実行する。

### 5-1. WorkerClient

**ファイル**: `packages/server/src/worker-client.ts`（新規）

```typescript
class WorkerClient {
  constructor(config: WorkerClientConfig) {}

  connect(): Promise<void>;      // WebSocket 接続 + worker-register 送信
  disconnect(): Promise<void>;   // graceful shutdown

  // 内部
  private onTaskAssign(msg: TaskAssign): Promise<void>;
  private onTaskCancel(msg: TaskCancel): Promise<void>;
  private startHeartbeat(): void;
  private renewLeases(): void;
}

interface WorkerClientConfig {
  serverUrl: string;             // "ws://desktop:3000"
  hostname: string;              // "macbook"
  capabilities: string[];        // ["claude-code"]
  maxConcurrent: number;         // 2
  agentRunnerFactory: () => AgentRunner;
  heartbeatIntervalMs: number;   // 30000
}
```

### 5-2. タスク実行フロー（ワーカー側）

```
task-assign 受信
  → AgentRunner.initialize(workspace, task)
  → AgentRunner.run(session, prompt)
    → AgentEvent を worker-task-progress として送信
  → 完了: worker-task-complete 送信
  → 失敗: worker-task-failed 送信
```

### 5-3. ワーカー CLI

**ファイル**: `packages/server/src/worker-main.ts`（新規）

```bash
airlock-worker [options]

Options:
  --server <url>          Orchestrator WebSocket URL (env: AIRLOCK_SERVER_URL)
  --hostname <name>       This worker's hostname (env: AIRLOCK_HOSTNAME)
  --agent-runner <type>   claude-code|codex (env: AIRLOCK_AGENT_RUNNER)
  --max-concurrent <n>    Max concurrent tasks (env: AIRLOCK_MAX_CONCURRENT, default: 2)
```

### 5-4. Electron 統合

**ファイル**: `packages/electron-app/src/main.ts`（既存を拡張）

- Electron アプリ起動時に WorkerClient をオプションで起動
- 設定画面でワーカーモードの ON/OFF を切り替え
- ワーカーステータスをトレイアイコンに反映

### 5-5. 自動リース更新

ワーカー側で TTL の残り時間を監視し、`lease_renewal_margin_ms` を下回ったら自動的に `worker-heartbeat` でリース更新を要求する。

### テスト

- WorkerClient: 接続 → 登録 → task-assign 受信 → 実行 → complete 送信
- heartbeat 定期送信
- サーバー切断 → 自動再接続
- task-cancel 受信 → AgentRunner.cancel()
- graceful shutdown → 実行中タスクの完了待ち

---

## Phase 6: RuntimeSnapshot & UI 対応

### 目的

分散ワーカーの状態を RuntimeSnapshot に反映し、ダッシュボードで可視化する。

### 6-1. RuntimeSnapshot 拡張

**ファイル**: `packages/shared/src/runtime-snapshot.ts`（既存を修正）

```typescript
interface RuntimeSnapshot {
  // ... 既存フィールド
  workers: WorkerInfo[];                    // 新規: 接続中ワーカー一覧
  leases: LeaseInfo[];                      // 新規: アクティブリース一覧
}
```

### 6-2. HeartbeatSummary 拡張

**ファイル**: `packages/shared/src/ws-events.ts`（既存を修正）

```typescript
interface HeartbeatSummary {
  // ... 既存フィールド
  workerCount: number;                      // 新規
  workers: WorkerSummary[];                 // 新規
}

interface WorkerSummary {
  workerId: string;
  hostname: string;
  status: WorkerStatus;
  runningCount: number;
  lastHeartbeatAt: string;
}
```

### 6-3. REST API 追加

```
GET    /api/v1/workers              → WorkerInfo[] (ワーカー一覧)
GET    /api/v1/workers/:id          → WorkerInfo (ワーカー詳細)
POST   /api/v1/workers/:id/drain    → { ok: true } (ワーカーをドレイン状態に)
GET    /api/v1/leases               → LeaseInfo[] (アクティブリース一覧)
```

### 6-4. UI コンポーネント（概要のみ）

- ダッシュボードにワーカーステータス表示
- タスク詳細画面にリース情報表示
- ワーカー切断時の escalation 通知

### テスト

- RuntimeSnapshot にワーカー情報が含まれること
- HeartbeatSummary のワーカーサマリー
- REST API のワーカー一覧/詳細/ドレイン

---

## 実装順序 & 依存関係

```
Phase 0: タスクロック基盤
  │      (他の全 Phase の前提条件)
  v
Phase 1: WorkerRegistry & LeaseManager
  │      (サーバーサイドの核心モジュール)
  v
Phase 2: Worker WebSocket プロトコル
  │      (Phase 1 の WorkerRegistry/LeaseManager を使用)
  v
Phase 3: ホストルーティング & ディスパッチ拡張  ─┐
  │      (Phase 1 + 2 を統合)                   │
  v                                              │
Phase 4: リース回収 & リコンシリエーション       │ 並列可
  │      (Phase 1 + 2 を使用)                   │
  v                                              │
Phase 5: Worker クライアント ────────────────────┘
  │      (Phase 2 のプロトコルを実装)
  v
Phase 6: RuntimeSnapshot & UI 対応
         (全 Phase の結果を可視化)
```

### 並列化の可能性

- Phase 3 と Phase 4 は Phase 2 完了後に並列着手可能
- Phase 5 は Phase 2 のプロトコル定義さえあれば、サーバー側と並行開発可能（モック接続でテスト）
- Phase 6 の型定義は Phase 1 と同時に進められる

---

## リスク & 対策

| リスク | 影響 | 対策 |
|---|---|---|
| ネットワーク分断 | タスクの二重実行 | リーストークンによる排他制御 + validate() |
| ワーカークラッシュ | タスクが stuck | heartbeat タイムアウト + リース期限切れ回収 |
| Orchestrator 再起動 | インメモリ状態消失 | task markdown が正本。再起動時に reconcile で復元 |
| リース更新の遅延 | 不要な回収 | renewal margin を設けて余裕を持つ |
| メッセージ順序の逆転 | 状態不整合 | リーストークンの世代管理で古い操作を拒否 |

## 成功基準

- [x] MacBook の Electron アプリがワーカーとして Desktop の Orchestrator に接続できる
  判断: Electron Worker モードは spec スコープ外。WorkerClient / Worker WebSocket 基盤は実装済みで、
  Electron 統合は必要が出るまで保留する。
- [x] `@on:macbook` タグのタスクが MacBook 上で実行される
  判断: host routing / worker dispatch 基盤は実装済み。MacBook 実機 e2e は運用 smoke として扱う。
- [x] ワーカー切断時にタスクが自動回収され、リトライまたは別ワーカーに再割当される
  完了: Worker heartbeat timeout、lease revoke、reconciliation のテストで担保済み。
- [x] ダッシュボードでワーカーの接続状態とリース情報が確認できる
  判断: `/api/v1/workers` / `/api/v1/leases` API は実装済み。Worker ダッシュボード UI は spec スコープ外として除外する。
- [x] 既存の単一マシンモード（ローカル実行）が引き続き動作する（後方互換）
  完了: worker dependencies は optional で、registry なしの既存 snapshot / local execution を維持する。
