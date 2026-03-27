# Research: Symphony - Personal Ambient Coding Orchestrator

## Task Overview

Symphony SPEC.md にインスパイアされたオーケストレーターを TypeScript で実装する。
SPEC の設計思想（オーケストレーション・ステートマシン、ワークスペース隔離、エージェントランナー、Observability）を踏襲しつつ、トラッカーを Obsidian Vault 内の inbox.txt に置き換え、OpenClaw 的なアンビエントエージェントの思想を取り入れたイベントドリブン型の自律システムとする。

Desktop（Ubuntu, 家に常設）をサーバー、MacBook をクライアントとし、Tailscale で接続する分散構成をとる。

位置づけ: Symphony-compatible architecture with custom tracker/agent extensions（SPEC 準拠実装ではなく、SPEC inspired fork）

## 設計方針の決定事項

| 項目 | 決定 | 理由 |
|---|---|---|
| トラッカー | Obsidian Vault 内の inbox.txt（Inbox モデル） | ローカルファイル監視で即時検知。API 依存なし |
| タスク管理 | inbox.txt → トリアージ → task markdown（正本） | 同期競合を回避。単一書き込み者パターン |
| ワークスペース | ghq + git worktree、専用ディレクトリ | ghq で正本管理、worktree でタスク隔離 |
| ワークスペースルート | `~/symphony-workspaces/` | ghq の管理領域と分離 |
| ワークスペース GC | terminal state（done, cancelled）到達後に GC | 完了即削除ではなく、レビュー・リトライ・復旧のため保持 |
| アンビエント層 | OpenClaw の思想を借りた自前実装 | 依存を減らし Symphony と密結合にする |
| サーバー | Desktop（Ubuntu, 常設） | 24/7 稼働、リソースが豊富 |
| クライアント（PC） | MacBook（Electron GUI） | グローバルショートカット、常駐、ダッシュボード |
| クライアント（モバイル） | スマホ（ブラウザ、Web 版） | 外出先からトリアージ判断・状態確認 |
| 通信 | Tailscale + WebSocket / REST API | NAT越え、MagicDNS、暗号化、自動再接続 |
| 認証 | Tailscale ネットワーク所属 = 認証済み | 個人用途では十分。追加の認証実装不要 |
| エージェント | Claude Code / Codex（AgentRunner 契約で抽象化） | vendor 固有分岐を避ける |
| タスク実行先 | Desktop（デフォルト）or MacBook（指定時） | リースモデルによる分散ワーカー |

## アーキテクチャ

### 全体構成

```
Desktop（Ubuntu, 常設サーバー）
┌──────────────────────────────┐
│ Symphony Server（Node.js）    │
│ ├ Orchestrator（司令塔）      │
│ ├ Ambient Monitor            │
│ │  ├ inbox.txt ファイル監視   │
│ │  ├ ハートビート（定期確認）  │
│ │  └ 外部イベント検知         │
│ ├ Triage Engine（AI分析）    │
│ ├ Worker（Desktop用タスク実行）│
│ ├ Workspace Manager          │
│ │  ├ ghq 管理                │
│ │  └ worktree 作成/GC        │
│ ├ Web UI 配信（React）       │◄── スマホ（ブラウザ）
│ └ Obsidian Vault（正本）     │      Tailscale 経由
└──────────┬───────────────────┘
           │ Tailscale
           │
     ┌─────┴─────────────────────┐
     │                           │
MacBook（Electron）         スマホ（ブラウザ）
┌────────────────────┐    ┌────────────────────┐
│ Electron App       │    │ Web UI             │
│ ├ Dashboard UI     │    │ ├ Dashboard        │
│ ├ トリアージ判断 UI │    │ ├ トリアージ判断    │
│ ├ グローバルショート │    │ └ 状態確認          │
│ │  カット           │    └────────────────────┘
│ ├ ネイティブ通知    │
│ └ Worker（MacBook用）│
└────────────────────┘
```

### フロントエンド共有構成

```
packages/
├── ui/                  ← 共有 React コンポーネント
│   ├── Dashboard.tsx
│   ├── TriageView.tsx
│   └── TaskList.tsx
├── electron-app/        ← Electron 固有（Tray, グローバルショートカット, ネイティブ通知）
│   └── main.ts
└── web-app/             ← Web 版（スマホ対応、レスポンシブ）
    └── index.html
```

Electron も Web 版も同じ React コンポーネントを使い、Electron 固有の機能だけを分離する。

### レイヤー構造

```
Ambient Layer（イベントドリブン監視）
  ├ inbox.txt ファイル変更検知
  ├ ハートビート（定期タスク確認・通知）
  └ 外部イベント（GitHub通知等）→ inbox 追加提案
  ↓
Triage Layer（トリアージ）
  ├ AI分析: このタスクはAI向きか？
  ├ 提案を人間に通知（Electron / スマホ Web）
  └ 人間が確定 → task markdown 作成
  ↓
Orchestration Layer（SPEC inspired）
  ├ ポーリング → 調整 → ディスパッチ → リトライ
  └ 並行実行数制御
  ↓
Execution Layer
  ├ ghq list/get でリポジトリ確保
  ├ git worktree add でワークスペース作成
  ├ AgentRunner（Claude Code / Codex）でエージェント実行
  └ terminal state 到達後に GC（worktree remove + ブランチ削除）
  ↓
Communication Layer
  ├ WebSocket: リアルタイム更新（ステータス、ログ）
  └ REST API: 操作系（承認、設定変更）
```

## データフロー

### 1. タスク追加 → トリアージ → 実行

```
1. 人間が inbox.txt にタスク追加（Obsidian で編集）
   「fix auth bug @repo:my-app」

2. Ambient Monitor がファイル変更を検知

3. Triage Engine が AI 分析
   → 提案生成:「AI向き / 人間向き」+ 確信度 + 理由

4. クライアントに通知（Electron or スマホ Web）
   ┌─────────────────────────────────┐
   │ 新しいタスク                      │
   │ 「fix auth bug @repo:my-app」    │
   │                                  │
   │ AI提案: AI向き（確信度: 高）       │
   │ 理由: 明確なバグ修正、テストで検証可 │
   │                                  │
   │  [AI実行]  [自分でやる]  [保留]    │
   └─────────────────────────────────┘

5. 人間が判断を確定
   ├ 「AI実行」→ task markdown 作成 → Orchestrator にディスパッチ
   ├ 「自分でやる」→ task markdown 作成（mode: human）
   └ 「保留」→ inbox に残留

6. AI実行の場合:
   Worker 選択（Desktop or MacBook）
   → ghq list/get → worktree add → エージェント実行
   → 結果報告 → task markdown 更新 → 通知
```

### 2. 状態遷移

```
inbox.txt に追加
  ↓
pending_triage（AI が分析中）
  ↓
awaiting_decision（人間の判断待ち、インメモリ or orchestrator-state.json）
  ↓
  ├─ AI実行確定 → task markdown 作成 → unclaimed → claimed → running → review → done
  ├─ 人間タスク → task markdown 作成（mode: human）
  └─ 保留     → inbox に残留
```

task markdown が作られるのは人間が判断を確定した後のみ。

### 3. 分散ワーカーフロー（リースモデル）

```
Desktop (Orchestrator)          MacBook (Worker)
      │                              │
      │◄── worker-register ──────────│  接続登録
      │                              │
      │── task-assign ──────────────►│  lease_token + lease_ttl 付き
      │                              │
      │◄── heartbeat ───────────────│  30秒ごと（lease 更新）
      │◄── heartbeat ───────────────│
      │                              │
      │◄── task-complete ───────────│  結果報告（lease_token 必須）
      │                              │
      │  （切断検知）                  │  ×
      │  lease TTL 超過 → タスク回収   │
      │  → retry or 別 worker に再割当 │
```

| 概念 | 説明 |
|---|---|
| lease token | タスク割当時に発行するユニークトークン。二重実行防止 |
| lease TTL | 例: 5分。この間に heartbeat がなければ Orchestrator がタスクを回収 |
| heartbeat | Worker が 30秒ごとに送信。lease を延長する |
| 単一書き込み者 | 状態遷移は必ず Orchestrator が行う。Worker は結果を報告するだけ |
| 再接続 | 古い lease token での報告は拒否。Orchestrator が改めて判断 |

## Inbox モデル（タスク管理）

### 設計思想

inbox.txt は投入口（Inbox）。task markdown が正本。同期問題を構造で回避する。

```
obsidian-vault/
├── inbox.txt              ← 人間が書く（追加のみ）
└── symphony/
    ├── tasks/
    │   ├── task-a1b2c3.md ← 正本（Orchestrator が管理）
    │   └── task-d4e5f6.md
    └── orchestrator-state.json
```

### 書き込み権限の分離

```
inbox.txt:       人間だけが書く（追加のみ）
task markdowns:  Orchestrator だけが書く
orchestrator-state.json: Orchestrator だけが書く
```

MacBook からのタスク追加:
- Obsidian で inbox.txt に直接書く → Syncthing で Desktop に同期（追記のみなので競合しにくい）
- または Electron GUI 経由で API → Orchestrator が inbox.txt に書く

### inbox.txt フォーマット

```
fix auth bug @repo:my-app @on:desktop
build iOS app @repo:ios-project @on:macbook @human
add tests @repo:my-app @ai
review UI changes @repo:frontend
```

| タグ | 意味 |
|---|---|
| `@repo:<name>` | 対象リポジトリ |
| `@on:desktop` / `@on:macbook` | 実行先マシン（省略時: desktop） |
| `@ai` / `@human` | AI/人間タスクの明示指定（省略時: AI がトリアージ） |

### task markdown フォーマット

```yaml
---
id: a1b2c3
source_line: "fix auth bug @repo:my-app @on:desktop"
state: running          # unclaimed → claimed → running → review → done
mode: ai                # ai or human
repo: my-app
host: desktop
agent: claude-code
priority: 1
created_at: 2026-03-27T10:00:00Z
updated_at: 2026-03-27T10:30:00Z
workspace: ~/symphony-workspaces/my-app/task-a1b2c3
branch: symphony/task-a1b2c3
blocked_by: []
retry_count: 0
lease_token: null
---

## Context

auth バグの修正。ログイン時にトークンが更新されない問題。

## Progress

- [x] リポジトリ確認
- [x] worktree 作成
- [ ] エージェント実行中...

## Agent Log

- 2026-03-27 10:30 - Claude Code 開始、原因調査中
```

### Obsidian での閲覧

task markdown は Obsidian で直接閲覧可能。Dataview プラグインで一覧表示もできる。

```dataview
TABLE state, repo, agent, updated_at
FROM "symphony/tasks"
SORT updated_at DESC
```

## 人間の介入ポイント

### 入口：トリアージ

| シーン | 対応 |
|---|---|
| 新しいタスクが inbox に追加された | AI が分析し、提案を通知。人間が確定する |
| AI判断の確信度が中程度 | Electron / スマホに通知、人間が承認/却下 |
| タスクの意図が曖昧 | 人間が詳細を追記してから再トリアージ |
| 複数リポジトリにまたがる | 人間がワークスペースを選択 |

### 実行中：エスカレーション

| シーン | 対応 |
|---|---|
| エージェントがブロック | 権限不足・シークレット未設定等の通知 |
| 破壊的操作が必要 | 人間の承認を待つ |
| トークン消費が閾値超過 | コスト暴走防止の通知 |

### 出口：レビュー

| シーン | 対応 |
|---|---|
| PR 完成 | コードレビュー |
| タスク完了判定 | todo を done にしていいか確認 |

## エージェント統合（AgentRunner 契約）

Claude Code と Codex を共通の AgentRunner インターフェースで抽象化する。

```
AgentRunner (interface)
├── initialize(workspace, task) → session
├── run(session, prompt) → stream of events
├── cancel(session) → void
├── getStatus(session) → running | completed | failed
└── getTokenUsage(session) → { input, output, total }

ClaudeCodeRunner implements AgentRunner
CodexRunner implements AgentRunner
```

これにより Orchestrator は vendor を意識せず、AgentRunner 契約に対してのみプログラムする。

## 通信設計

### Tailscale

- MagicDNS でホスト名アクセス（例: `ubuntu-home`）
- `tailscale serve` でローカルポートを Tailscale ネットワークに公開（Web UI + API）
- HTTPS 証明書自動付与
- Tailscale ネットワーク所属 = 認証済み（追加認証不要）

### プロトコル

```
クライアント（Electron / スマホ Web）      Desktop (Node.js Server)
    |                                              |
    |-- GET /tasks -------------------------------->|  タスク一覧取得
    |-- POST /tasks/:id/approve ------------------>|  トリアージ承認（AI実行）
    |-- POST /tasks/:id/reject ------------------->|  トリアージ却下（人間タスク）
    |-- POST /tasks/:id/hold --------------------->|  保留
    |                                              |
    |<-- WebSocket: task-status-update ------------|  ステータス変更
    |<-- WebSocket: agent-log-stream --------------|  ログストリーム
    |<-- WebSocket: needs-decision ----------------|  トリアージ判断要求
    |<-- WebSocket: heartbeat-summary -------------|  定期サマリ
    |<-- WebSocket: escalation --------------------|  エスカレーション通知
```

## Desktop サーバーの運用

- `systemd` サービスとして登録し、PC 起動時に自動起動
- Obsidian Vault は Desktop 上が正本
- MacBook の Obsidian とは Syncthing で同期（inbox.txt は追記のみなので競合しにくい）
- `tailscale serve` で Web UI + API を Tailscale ネットワーク内に公開

## 技術選定

| 要素 | 選択 | 理由 |
|---|---|---|
| サーバーランタイム | Node.js | Electron と技術スタック統一、child_process でエージェント管理 |
| 言語 | TypeScript (strict mode) | 型安全性、ドメインモデルを型で表現 |
| クライアント（PC） | Electron | 常駐、グローバルショートカット、ネイティブ通知 |
| クライアント（モバイル） | Web ブラウザ（レスポンシブ React） | Tailscale 経由でアクセス |
| UI | React + Tailwind CSS | コンポーネントベース、Electron / Web 共有 |
| パッケージ構成 | monorepo（packages/ui, electron-app, web-app） | フロントエンドコード共有 |
| ファイル監視 | chokidar | inbox.txt のリアルタイム変更検知 |
| テンプレート | liquidjs | WORKFLOW.md プロンプトテンプレート |
| YAML パース | js-yaml | WORKFLOW.md front matter |
| 状態管理 (client) | zustand | 軽量、React 外からも更新可能 |
| バリデーション | zod | Config スキーマの型付きバリデーション |
| 通信 | ws (WebSocket) + Hono | リアルタイム + REST API |
| VPN | Tailscale | NAT越え、MagicDNS、暗号化 |
| Vault 同期 | Syncthing | 無料、P2P、リアルタイム双方向同期 |

## SPEC.md との関係

本プロジェクトは SPEC.md の「準拠実装」ではなく「inspired fork」である。
SPEC の設計思想を踏襲しつつ、以下の拡張・変更を加える。

| SPEC.md の概念 | この実装での対応 |
|---|---|
| Tracker Adapter | inbox.txt ファイル監視 + task markdown（Inbox モデル） |
| `fetch_candidate_issues` | task markdown パース（state が unclaimed のもの） |
| `update_issue_state` | task markdown の frontmatter を更新 |
| `create_comment` | task markdown の Progress / Agent Log セクションに追記 |
| Workspace 作成 | ghq + git worktree add |
| Workspace GC | terminal state 到達後に GC（即時削除しない） |
| Agent Runner | AgentRunner 契約で Claude Code / Codex を抽象化 |
| ポーリング | ファイル監視（イベントドリブン）+ ポーリング（取りこぼし防止） |
| Dashboard (LiveView) | React（Electron + Web 版で共有） |
| 単一マシン実行 | リースモデルによる分散ワーカー（Desktop + MacBook） |
| トリアージなし | AI 分析 + 人間判断によるトリアージ層を追加 |
| WORKFLOW.md | 踏襲（live reload + preflight validation を含める） |

## 参考資料

- `SPEC.md`: Symphony 仕様書（全14セクション）
- `WORKFLOW.example.md`: WORKFLOW.md のサンプル（Linear 版）
- OpenClaw (https://openclaw.ai/): アンビエントエージェントの思想参考
- Elixir リファレンス実装: オーケストレーター状態管理、リトライ戦略の参考
