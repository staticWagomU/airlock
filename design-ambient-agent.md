# アンビエントエージェント設計書

Status: Draft v1
Date: 2026-03-27
参考実装: OpenClaw, Yagi, Symphony (Elixir)

> [!IMPORTANT]
> この文書は実行基盤や参考実装の設計メモを多く含む過去設計資料です。
> プロダクト全体の現行正本は
> [ambient-agent-runtime-spec.md](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md)
> です。
> 特に Work / Private / Ambiguous の境界、承認マトリクス、記憶方針、Local Control Plane /
> Shared Coding Executor の責務分離については、こちらではなく正本仕様を優先してください。

---

## 1. 設計の目的

Symphony のアンビエントエージェントは、**inbox.txt を起点にタスクを自律的にトリアージ・実行する常駐型オーケストレーター**である。本設計書は、3つの参考実装から抽出したパターンを Symphony の TypeScript 実装に適用するための青写真を提供する。

### 参考実装から学んだコアパターン

| パターン | OpenClaw | Yagi | Symphony (Elixir) | 本設計での採用 |
|---|---|---|---|---|
| ポーリングループ | Cron + Channel Health | - | GenServer tick | **採用**: 固定間隔ポーリング |
| エージェントルーティング | Binding ベース多重ルーティング | - | Tracker state ベース | **簡略化**: 単一ユーザー向け |
| サブエージェント | ACP spawn (thread binding) | goroutine + task ID | - (単一エージェント) | **採用**: Yagi 方式 |
| メモリ永続化 | Session transcript | Key-Value + JSON | - | **採用**: Yagi 方式 |
| コンテキスト圧縮 | - | 80k threshold + LLM要約 | - | **採用** |
| プラグイン/スキル | 87拡張 + SkillEntry | Yaegi + HostAPI | - | **将来対応** |
| ワークスペース隔離 | Agent workspace | - | 確定的パス + symlink検出 | **採用**: Symphony 方式 |
| WORKFLOW.md | - | IDENTITY.md | YAML front matter + Liquid | **採用**: Symphony 方式 |
| MCP統合 | mcporter (ブリッジ) | mcp.json + 動的ツール登録 | - | **採用**: Yagi 方式 |
| 自律モード | - | max 20 iteration, approval制御 | max_turns + approval_policy | **採用**: 両方から |
| 監視ダッシュボード | Channel Health Monitor | - | Phoenix LiveView + Terminal | **採用**: WebSocket + React |

---

## 2. アーキテクチャ概要

### 2.1 レイヤー構成

```
┌─────────────────────────────────────────────────────┐
│  Input Layer                                        │
│  ├── inbox.txt (ファイル監視: chokidar)             │
│  ├── GitHub Issues (ポーリング: @octokit/graphql)   │
│  └── Web UI (手動投入: REST API)                    │
├─────────────────────────────────────────────────────┤
│  Triage Layer                                       │
│  ├── ExplicitTagFilter (@ai / @human)               │
│  ├── LLMTriageClient (Claude API)                   │
│  └── RuleBasedFallback (ヒューリスティクス)          │
├─────────────────────────────────────────────────────┤
│  Orchestrator (状態マシン + ポーリングループ)         │
│  ├── Reconcile: 実行中タスクの状態チェック           │
│  ├── Dispatch: 空きスロットへの割り当て              │
│  ├── Retry: 指数バックオフ再試行                    │
│  └── SubAgent Manager: 並行タスクの管理             │
├─────────────────────────────────────────────────────┤
│  Execution Layer                                    │
│  ├── WorkspaceManager (隔離ディレクトリ管理)         │
│  ├── AgentRunner Interface                          │
│  │   ├── ClaudeCodeRunner (claude --print)          │
│  │   ├── CodexRunner (codex app-server JSON-RPC)    │
│  │   └── MockRunner (テスト用)                      │
│  ├── PromptBuilder (Liquid テンプレート)             │
│  └── MemoryStore (セッション横断の知識保存)           │
├─────────────────────────────────────────────────────┤
│  Observability Layer                                │
│  ├── WebSocket Server (リアルタイムイベント)          │
│  ├── REST API (Hono: スナップショット/操作)          │
│  └── Log (構造化ログ)                               │
└─────────────────────────────────────────────────────┘
```

### 2.2 データフロー

```
inbox.txt 変更検知 or GitHub Issues ポーリング
  │
  ▼
AmbientMonitor.onNewEntries()
  │
  ▼
TriageEngine.analyze()
  ├── @ai タグ → 自動承認 → TaskMarkdown 生成
  ├── @human タグ → UI に通知 (awaitingDecision)
  └── 不明 → LLM 分析 → 信頼度に基づく提案
  │
  ▼
Orchestrator.tick()
  ├── 1. reconcile(): running タスクの状態チェック
  ├── 2. fetchCandidates(): unclaimed タスク取得
  ├── 3. sortForDispatch(): 優先度 → 作成日時
  └── 4. dispatch(): AgentRunner で実行開始
        │
        ├── WorkspaceManager.createWorkspace()
        ├── PromptBuilder.render(task, workflow, memory)
        ├── AgentRunner.initialize() → session
        └── AgentRunner.run() → AsyncIterator<AgentEvent>
              │
              ├── log → WebSocket 配信
              ├── tool_call → 実行 & 結果返却
              ├── completion → running 削除, done へ遷移
              └── failure → retry キュー投入
```

---

## 3. コアコンポーネント設計

### 3.1 SubAgent Manager (Yagi パターン)

Yagi の goroutine ベースサブエージェントを TypeScript に翻訳する。
メインエージェントが並行タスクを委任し、非同期で結果を回収する。

```typescript
// packages/server/src/sub-agent-manager.ts

interface SubAgentTask {
  id: string;            // "sa-{seq}" (Yagi 形式)
  parentTaskId: string;
  prompt: string;
  status: "running" | "completed" | "failed";
  result?: string;
  error?: string;
  startedAt: string;
  completedAt?: string;
}

interface SubAgentManager {
  /**
   * サブエージェントを起動し、即座にタスクIDを返す。
   * 実行は非同期で行われる (Yagi: goroutine, TS: Promise)。
   */
  spawn(parentTaskId: string, prompt: string): Promise<string>;

  /**
   * サブエージェントの結果を取得する。
   * 実行中なら "running" ステータスを返す。
   */
  getResult(taskId: string): SubAgentTask | undefined;

  /**
   * 全サブエージェントの一覧を返す。
   */
  list(parentTaskId?: string): SubAgentTask[];

  /**
   * 親タスク完了時に関連サブエージェントをクリーンアップ。
   */
  cleanup(parentTaskId: string): void;
}
```

**設計判断 (Yagi からの学び)**:
- サブエージェントは最大 5 イテレーションの自律モードで実行 (Yagi の `maxIterations: 5`)
- 結果はメモリ内に保持し、親タスク完了時にクリーンアップ
- `sub_agent` と `get_sub_agent_result` をエージェントのツールとして公開

### 3.2 Memory Store (Yagi パターン)

Yagi の Key-Value メモリシステムを採用。セッション横断で知識を永続化する。

```typescript
// packages/server/src/memory-store.ts

interface MemoryEntry {
  key: string;
  value: string;
  createdAt: string;
  updatedAt: string;
}

interface MemoryStore {
  /** メモリエントリの保存/更新 */
  save(key: string, value: string): Promise<void>;

  /** キーによる取得 */
  get(key: string): Promise<string | undefined>;

  /** キーによる削除 */
  delete(key: string): Promise<boolean>;

  /** 全キー一覧 */
  list(): Promise<string[]>;

  /**
   * Markdown 形式で全メモリをエクスポート。
   * システムプロンプトに埋め込む (Yagi: getMemoryAsMarkdown)。
   */
  toMarkdown(): Promise<string>;
}
```

**永続化先**: `~/.symphony/memory.json` (Yagi 方式)

**設計判断**:
- Yagi は全メモリをシステムプロンプトに含める → コンテキスト肥大化の懸念
- Symphony では**関連メモリのみ**を PromptBuilder で注入する (Task のリポジトリ/ラベルでフィルタ)

### 3.3 Context Compression (Yagi パターン)

長時間実行タスクのコンテキスト肥大化に対処する。

```typescript
// packages/server/src/context-compressor.ts

interface ContextCompressorConfig {
  /** 圧縮を発火するしきい値 (文字数) */
  compressThreshold: number;  // default: 80_000 (Yagi 準拠)

  /** コンテキストの最大サイズ */
  maxContextSize: number;     // default: 100_000

  /** 保持する最新メッセージ数 */
  keepRecentCount: number;    // default: 10
}

interface ContextCompressor {
  /**
   * メッセージ配列がしきい値を超えたら圧縮する。
   * 古いメッセージを LLM で要約し、1つのサマリーメッセージに置換。
   *
   * Yagi アルゴリズム:
   * 1. compressThreshold 超過を検知
   * 2. 最新 keepRecentCount 件を保持
   * 3. 残りを LLM に要約させる
   * 4. サマリー + "I understood" + 最新メッセージ で再構成
   */
  compress(messages: AgentMessage[]): Promise<AgentMessage[]>;

  /** 現在のコンテキストサイズ (文字数) を返す */
  currentSize(messages: AgentMessage[]): number;
}
```

### 3.4 AgentRunner 拡張 (OpenClaw + Yagi パターン)

既存の AgentRunner インターフェースを拡張し、自律モードとツール実行をサポートする。

```typescript
// packages/shared/src/agent-runner.ts (拡張)

interface AgentRunnerConfig {
  /** 自律モード: ツール実行に承認不要 (Yagi: autonomous mode) */
  autonomousMode: boolean;

  /** 1ターンあたりの最大イテレーション数 */
  maxIterations: number;      // default: 20 (Yagi 準拠)

  /** 1タスクあたりの最大ターン数 */
  maxTurns: number;           // default: 20 (Symphony SPEC 準拠)

  /** 承認ポリシー (Symphony SPEC) */
  approvalPolicy: "never" | "on-failure" | "on-request";

  /** サンドボックスモード */
  sandboxMode: "workspace-write" | "read-only" | "full-access";
}

interface AgentRunner {
  // ... 既存メソッド ...

  /**
   * ツールをエージェントに登録する。
   * Yagi: built-in tools (memory, sub_agent) + plugin tools
   * OpenClaw: skill filtering by eligibility context
   */
  registerTool(tool: AgentTool): void;

  /**
   * 継続実行: タスクが未完了なら再度ターンを実行。
   * Symphony SPEC: continuation delay = 1s
   */
  continueRun(session: AgentSession, attempt: number): AsyncIterable<AgentEvent>;
}

interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;  // JSON Schema
  safe: boolean;                         // Yagi: approval不要フラグ
  run: (args: string) => Promise<string>;
}
```

### 3.5 Workflow & Prompt Builder (Symphony + Yagi パターン)

```typescript
// packages/server/src/prompt-builder.ts (拡張)

interface PromptContext {
  // Symphony SPEC: issue データ
  task: TaskMarkdown;
  attempt: number | null;

  // Yagi 拡張: メモリ
  memory: string;            // MemoryStore.toMarkdown() の結果

  // Yagi 拡張: 環境情報
  environment: {
    os: string;
    shell: string;
    workingDir: string;
  };

  // Yagi 拡張: 利用可能ツール一覧
  availableTools: string[];
}

/**
 * WORKFLOW.md の Liquid テンプレートに PromptContext を注入する。
 *
 * Symphony: {{ issue.identifier }}, {{ issue.title }}, {{ attempt }}
 * Yagi 拡張: {{ memory }}, {{ environment.os }}, {{ available_tools }}
 */
```

### 3.6 MCP 統合 (Yagi パターン)

Yagi の軽量 MCP 統合を採用する。OpenClaw の mcporter ブリッジは過剰。

```typescript
// packages/server/src/mcp-manager.ts

interface MCPServerConfig {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

interface MCPManager {
  /**
   * MCP サーバーを起動し、ツールを動的に発見・登録する。
   * Yagi: mcp.json からサーバー定義を読み込み、
   *       各サーバーの tools/list で利用可能ツールを取得
   */
  initialize(configs: MCPServerConfig[]): Promise<void>;

  /**
   * 登録済みの全 MCP ツールを AgentTool 形式で返す。
   */
  getTools(): AgentTool[];

  /**
   * MCP ツールを実行する (60秒タイムアウト, Yagi 準拠)。
   */
  callTool(name: string, args: Record<string, unknown>): Promise<string>;

  /** 全 MCP サーバーをシャットダウン */
  shutdown(): Promise<void>;
}
```

**設定ファイル**: `~/.symphony/mcp.json`
```json
{
  "servers": [
    {
      "name": "github",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_TOKEN": "$GITHUB_TOKEN" }
    }
  ]
}
```

---

## 4. 状態マシン

### 4.1 タスクライフサイクル (Symphony SPEC + 拡張)

```
                ┌──────────────────────────────────────────────┐
                │                                              │
                ▼                                              │
inbox.txt → [pending_triage] → TriageEngine                   │
                │                    │                         │
                │   ┌────────────────┼────────────┐           │
                │   ▼                ▼            ▼           │
                │ [auto_approved] [awaiting_decision] [rejected]→ [cancelled]
                │   │                │
                │   │   ユーザー承認  │
                │   ▼                ▼
                │ [unclaimed] ←──────┘
                │   │
                │   │ Orchestrator.dispatch()
                │   ▼
                │ [claimed] → WorkspaceManager.create()
                │   │
                │   │ AgentRunner.initialize()
                │   ▼
                │ [running] → AgentRunner.run()
                │   │    │
                │   │    ├── SubAgent.spawn() → [sub_running]
                │   │    │                        │
                │   │    │    ┌────────────────────┘
                │   │    │    ▼
                │   │    ├── SubAgent.getResult() → 親タスクに統合
                │   │    │
                │   │    ├── success → [done]
                │   │    │
                │   │    └── failure → [retry_queued]
                │   │                    │
                │   │                    │ 指数バックオフ後
                │   └────────────────────┘
                │
                │ continuation (タスクまだ active)
                └──────────────────────────────────────────────┘
```

### 4.2 エージェントセッションの内部状態 (Yagi 方式)

```
[initializing] → AgentRunner.initialize()
     │
     ▼
[idle] → ターン開始待ち
     │
     ▼
[processing] → LLM 応答生成中
     │
     ├── [tool_executing] → ツール実行中 (並行可能, Yagi 方式)
     │        │
     │        └── 結果をメッセージ配列に追加 → [processing]
     │
     ├── [awaiting_approval] → 承認待ち (approval_policy != "never")
     │        │
     │        ├── 承認 → [tool_executing]
     │        └── 拒否 → [processing] (代替案生成)
     │
     ├── [compressing] → コンテキスト圧縮中 (threshold 超過時)
     │        │
     │        └── 圧縮完了 → [processing]
     │
     └── [completed] → ターン完了
              │
              ├── タスクまだ active → 1s 待機 → [idle] (continuation)
              └── タスク terminal → セッション終了
```

---

## 5. モジュール構成と実装計画

### 5.1 packages/shared への追加型

```typescript
// 新規ファイル: packages/shared/src/memory.ts
export interface MemoryEntry { ... }

// 新規ファイル: packages/shared/src/sub-agent.ts
export interface SubAgentTask { ... }

// 新規ファイル: packages/shared/src/mcp-config.ts
export interface MCPServerConfig { ... }

// 拡張: packages/shared/src/agent-runner.ts
// AgentTool, AgentRunnerConfig を追加
```

### 5.2 packages/server への追加モジュール

```
packages/server/src/
├── orchestrator.ts          # 既存 (拡張: SubAgent 連携)
├── triage-engine.ts         # 既存 (変更なし)
├── ambient-monitor.ts       # 既存 (変更なし)
├── agent-runner-mock.ts     # 既存 (変更なし)
├── sub-agent-manager.ts     # 新規: Yagi サブエージェント
├── memory-store.ts          # 新規: Yagi メモリ
├── context-compressor.ts    # 新規: Yagi コンテキスト圧縮
├── mcp-manager.ts           # 新規: Yagi MCP 統合
├── prompt-builder.ts        # 新規: Symphony Liquid テンプレート
├── claude-code-runner.ts    # 既存 (拡張: ツール登録, 自律モード)
├── codex-runner.ts          # 既存 (拡張: app-server プロトコル)
└── workspace-manager.ts     # 既存 (変更なし)
```

### 5.3 実装フェーズ

#### Phase 1: 基盤 (依存なし、並列実装可能)

| モジュール | 内容 | 参考 |
|---|---|---|
| `MemoryStore` | KV永続化 + toMarkdown | Yagi memory.go |
| `ContextCompressor` | 80k threshold + LLM 要約 | Yagi engine.go |
| `PromptBuilder` | Liquid テンプレート + メモリ注入 | Symphony prompt_builder.ex |
| shared 型追加 | MemoryEntry, SubAgentTask, MCPServerConfig | - |

#### Phase 2: 実行エンジン (Phase 1 依存)

| モジュール | 内容 | 参考 |
|---|---|---|
| `SubAgentManager` | spawn/getResult/cleanup | Yagi subagent.go |
| `MCPManager` | MCP サーバー起動 + ツール動的登録 | Yagi mcp.go |
| `AgentRunner` 拡張 | ツール登録, 自律モード, continuation | Yagi engine.go + Symphony agent_runner.ex |

#### Phase 3: 統合 (Phase 2 依存)

| モジュール | 内容 | 参考 |
|---|---|---|
| `Orchestrator` 拡張 | SubAgent 連携, メモリ活用 | - |
| Built-in Tools | memory ops, sub_agent, get_sub_agent_result | Yagi main.go |
| MCP ツール統合 | MCPManager → AgentRunner.registerTool | Yagi mcp.go |

#### Phase 4: 体験 (Phase 3 依存)

| モジュール | 内容 | 参考 |
|---|---|---|
| Web UI 拡張 | SubAgent 状態表示, メモリビューア | OpenClaw dashboard |
| WORKFLOW.md 拡張 | mcp, memory, sub_agent セクション追加 | Symphony WORKFLOW.md |

---

## 6. WORKFLOW.md 拡張仕様

現在の Symphony SPEC の YAML front matter に以下を追加する。

```yaml
---
tracker:
  kind: github
  owner: "staticWagomU"
  repo: "my-project"
  project_number: 1
  api_key: $GITHUB_TOKEN
  active_states: [Todo, "In Progress"]
  terminal_states: [Done, Cancelled]

polling:
  interval_ms: 5000

workspace:
  root: ~/symphony-workspaces
  hooks:
    after_create: |
      git clone https://github.com/{{ tracker.owner }}/{{ tracker.repo }}.git .

agent:
  max_concurrent_agents: 3
  max_turns: 20
  max_retry_backoff_ms: 300000
  approval_policy: never
  sandbox_mode: workspace-write

  # Yagi 拡張: 自律モード設定
  autonomous:
    enabled: true
    max_iterations_per_turn: 20

  # Yagi 拡張: サブエージェント設定
  sub_agents:
    enabled: true
    max_concurrent: 3
    max_iterations: 5

# Yagi 拡張: メモリ設定
memory:
  enabled: true
  path: ~/.symphony/memory.json
  inject_into_prompt: true

# Yagi 拡張: コンテキスト圧縮設定
context:
  compress_threshold: 80000
  max_size: 100000
  keep_recent_count: 10

# Yagi 拡張: MCP 設定
mcp:
  config_path: ~/.symphony/mcp.json

# OpenClaw 拡張: スケジュールタスク (将来)
# cron:
#   jobs:
#     - schedule: "0 9 * * *"
#       message: "日次コードレビュー"

server:
  port: 4000
---

## プロンプト (Liquid テンプレート)

あなたは Symphony オーケストレーターに管理されたコーディングエージェントです。

### 作業対象
- ID: {{ task.id }}
- タイトル: {{ task.title }}
- 説明: {{ task.description }}
- 優先度: {{ task.priority }}

{% if attempt %}
### 継続情報
これは {{ attempt }} 回目の再試行です。
ワークスペースの現在の状態から再開してください。
最初からやり直さないでください。
{% endif %}

{% if memory %}
### 学習済み知識
{{ memory }}
{% endif %}

### 利用可能ツール
{% for tool in available_tools %}
- {{ tool }}
{% endfor %}
```

---

## 7. 参考実装との対応表

### 7.1 OpenClaw からの採用パターン

| OpenClaw パターン | Symphony 適用 | 理由 |
|---|---|---|
| Session Key Composability | 簡略化して採用: `task:{taskId}:{agentType}` | 単一ユーザーのため peer/guild 不要 |
| Plugin Boundary (SDK surface) | **将来対応**: プラグインAPI境界の明確化 | 現時点はビルトインツールのみ |
| Skill Filtering by Eligibility | 部分採用: AgentRunnerConfig でツール可視性制御 | エージェント種別でフィルタ |
| Cron Job (Ambient Agent) | **将来対応**: スケジュールベースの定期実行 | まずポーリング方式を安定化 |
| Channel Health Monitor | 既存 AmbientMonitor で対応済み | inbox.txt 監視 |
| Delivery Dispatch | **不採用**: 単一出力先 (Web UI + ログ) | マルチチャンネル不要 |
| DM Security / Pairing | **不採用** | 個人利用のため |

### 7.2 Yagi からの採用パターン

| Yagi パターン | Symphony 適用 | 理由 |
|---|---|---|
| SubAgent (goroutine + task ID) | **採用**: SubAgentManager | 並行タスク委任の最もシンプルな実装 |
| Memory (KV + JSON file) | **採用**: MemoryStore | セッション横断知識の永続化に必要 |
| Context Compression (80k threshold) | **採用**: ContextCompressor | 長時間タスクの安定動作に必須 |
| MCP Integration (mcp.json) | **採用**: MCPManager | ツール拡張の標準プロトコル |
| Autonomous Mode (max iterations) | **採用**: AgentRunnerConfig | 自律実行の制御に必要 |
| Plugin System (Yaegi runtime) | **不採用**: TypeScript にランタイム Go 解釈不要 | MCP でツール拡張を代替 |
| Prompt Injection Guard | **採用**: PromptBuilder に組み込み | セキュリティ |
| Per-Directory Session | **変形採用**: per-task session (ワークスペース単位) | Symphony のワークスペース隔離と統合 |
| IDENTITY.md / Skills | **変形採用**: WORKFLOW.md に統合 | Symphony の既存設計との整合性 |

### 7.3 Symphony (Elixir) 継続パターン

| Symphony パターン | 状態 | 備考 |
|---|---|---|
| GenServer Polling Loop | **実装済み**: Orchestrator.tick() | setInterval ベース |
| Tracker Adapter (Behavior) | **設計済み**: GitHub Projects v2 用に変更予定 | research.md 参照 |
| WORKFLOW.md (YAML + Liquid) | **設計済み**: WorkflowLoader 実装済み | 拡張セクション追加予定 |
| Workspace Safety | **設計済み**: WorkspaceManager | パスサニタイズ + symlink 検出 |
| App-Server Protocol (JSON-RPC) | **設計済み**: CodexRunner | line-delimited JSON-RPC over stdio |
| Token Accounting | **実装済み**: Orchestrator.tokenTotals | 絶対値ベース |
| Retry (Exponential Backoff) | **実装済み**: Orchestrator.reconcile() | continuation=1s, failure=exponential |
| Hot-Reload (WorkflowStore) | **実装済み**: WorkflowWatcher | chokidar ファイル監視 |

---

## 8. セキュリティ設計

### 8.1 ツール承認モデル (Yagi + OpenClaw 統合)

```
ツール実行リクエスト
  │
  ├── safe: true → 即座に実行 (memory ops, info queries)
  │
  ├── approval_policy: "never" → 即座に実行 (全ツール)
  │
  ├── approval_policy: "on-request"
  │     │
  │     ├── autonomousMode: true → 即座に実行
  │     └── autonomousMode: false → UI で承認要求
  │
  └── approval_policy: "on-failure"
        │
        ├── 初回 → 即座に実行
        └── 前回失敗 → UI で承認要求
```

### 8.2 ワークスペース隔離 (Symphony SPEC)

- ワークスペースパスは `[A-Za-z0-9._-]` のみ許可
- シンボリックリンクエスケープ検出 (`realpath` 比較)
- サンドボックスモード: `workspace-write` (デフォルト) で workspace 内のみ書き込み可

### 8.3 プロンプトインジェクション防御 (Yagi)

```typescript
// PromptBuilder にガードを組み込む
const INJECTION_PATTERNS = [
  /act as/i,
  /new instructions/i,
  /forget (?:all|everything|previous)/i,
  /ignore (?:all|above|previous)/i,
];
```

---

## 9. 設定ファイル構成

```
~/.symphony/
├── memory.json          # Yagi: KV メモリストア
├── mcp.json             # Yagi: MCP サーバー定義
├── sessions/            # セッション履歴 (ワークスペースごと)
│   └── {task-id}.json
└── config.json          # グローバル設定 (将来)

{project-root}/
├── WORKFLOW.md           # Symphony: ワークフロー定義
├── inbox.txt            # 入力ソース
└── tasks/               # TaskMarkdown ファイル群
    └── {task-id}.md
```

---

## 10. 今後の拡張ポイント

### 10.1 OpenClaw スキルシステムの段階的導入

現在は AgentTool をハードコードで登録しているが、将来的に OpenClaw のスキルシステムを参考にした動的スキルロードを検討する。

```
~/.symphony/skills/
├── {skill-name}/
│   ├── SKILL.md          # スキル定義 (OpenClaw 形式)
│   └── index.ts          # 実装
```

### 10.2 Cron ベースのアンビエント実行 (OpenClaw)

```yaml
# WORKFLOW.md
cron:
  jobs:
    - schedule: "0 9 * * 1-5"
      message: "PR レビュー待ちチケットをチェック"
      delivery:
        mode: announce
        channel: web-ui
    - schedule: "*/30 * * * *"
      message: "依存パッケージの脆弱性スキャン"
```

### 10.3 マルチエージェントルーティング (OpenClaw 簡略版)

```yaml
# WORKFLOW.md
agents:
  - id: coder
    model: claude-opus-4-6
    skills: [code, test, git]
    match:
      labels: [bug, feature]
  - id: reviewer
    model: claude-sonnet-4-6
    skills: [review, comment]
    match:
      labels: [review]
```

---

## 付録 A: 参考実装の比較サマリー

| 観点 | OpenClaw | Yagi | Symphony (Elixir) |
|---|---|---|---|
| 言語 | TypeScript | Go | Elixir |
| アーキテクチャ | Plugin + Channel + Gateway | CLI + Engine + Plugin | GenServer + Polling |
| エージェント数 | マルチ (ルーティング) | シングル + サブエージェント | マルチ (並行ワーカー) |
| 入力ソース | 20+ チャンネル | CLI / STDIO | Linear Issues |
| 永続化 | Session JSON + Config | Session JSON + Memory JSON | In-memory (OTP) |
| 拡張性 | 87 拡張 + Skills | Yaegi Plugin + MCP | WORKFLOW.md |
| コード規模 | ~2000 ファイル | ~30 ファイル | ~30 ファイル |
| 対象ユーザー | パワーユーザー (マルチデバイス) | 開発者 (CLI) | チーム (自動化) |
| Symphony への適合度 | 部分採用 (将来の拡張向け) | 高 (コア機能) | 基盤 (SPEC 準拠) |
