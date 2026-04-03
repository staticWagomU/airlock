# リファクタ方針表

Status: Draft
Date: 2026-04-03
Related:
- [アンビエントエージェント運用仕様書](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md)
- [アンビエントエージェント設計書](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/design-ambient-agent.md)

---

## 1. 方針の前提

本リファクタの前提は以下である。

- `refferencies/symphony/` はプロダクト全体の土台ではなく、主に `Shared Coding Executor` の参考実装として扱う
- プロダクトの最上位概念は tracker ではなく `Work / Private / Ambiguous` 境界とする
- ローカルを `Local Control Plane`、サーバーを `Remote Execution Plane` として再定義する
- `todo.txt` のような軽量入力は残しつつ、正本は構造化ストアに移す

---

## 2. 全体方針表

| 対象 | 現状 | 方針 | 判断 |
|---|---|---|---|
| `refferencies/symphony/` の思想 | tracker 起点の unattended coding orchestrator | `Shared Coding Executor` の参考に限定 | 一部採用 |
| システムの主役 | server / orchestrator / worker | `Local Control Plane` を主役に再定義 | 再配置 |
| タスクの正本 | text + markdown 寄り | SQLite 正本 + text-first input | 置換 |
| 境界モデル | `ai/human`、`host`、task 単位中心 | `work/private/ambiguous` 中心 | 置換 |
| 記憶 | 単一 memory store 寄り | work/private × short/long の分離 | 置換 |
| コーディング実行 | server 主導が中心 | local + remote の shared executor | 再定義 |
| コミュニケーション連携 | 未整備 | read/draft/write/send の capability model | 新設 |
| Electron | ダッシュボード寄り | local control plane host に昇格 | 拡張 |

---

## 3. `refferencies/symphony/` 扱い方針

### 3.1 採用するもの

| 項目 | 理由 | 扱い |
|---|---|---|
| ポーリング / reconcile / dispatch / retry | 長時間コーディング実行基盤として有効 | `Shared Coding Executor` に採用 |
| workspace 隔離 | ローカル/リモート実行ともに必要 | そのまま継承 |
| worker モデル | remote coding worker に直結する | そのまま活用 |
| app-server / runner 抽象 | Claude Code / Codex 実行の共通基盤になる | 継承 |
| observability | 実行監視に有効 | executor 監視用に活用 |

### 3.2 主役から降ろすもの

| 項目 | 理由 | 扱い |
|---|---|---|
| tracker 起点の世界観 | 今回の主語は issue ではなく個人タスクと文脈 | 最上位概念から外す |
| unattended で全部進める前提 | 仕事側の承認ポリシーと衝突 | 採用しない |
| issue state 中心の state machine | `work/private/ambiguous` と task enrichment が主軸になる | task state に置換 |
| tracker comment / issue mutation 中心の運用 | メール/Slack/カレンダー等の多ソースに合わない | ローカル task store 中心へ移行 |

### 3.3 採用しないもの

| 項目 | 理由 |
|---|---|
| tracker を唯一の正本にする設計 | 個人アンビエント用途に不適合 |
| 人間確認を極小化する思想 | 仕事側の安全境界と衝突 |
| 外部状態を前提にした task lifecycle | text-first input と enrichment モデルに合わない |

---

## 4. パッケージ別リファクタ方針

### 4.1 `packages/server`

再定義:
- `Shared Coding Executor Server`

| 項目 | 現状 | 方針 |
|---|---|---|
| 役割 | オーケストレータ本体 | 実行基盤に責務を限定 |
| 入力 | inbox/task/triage 寄り | `task packet` 受付中心へ寄せる |
| memory | server 側補助機能 | 境界記憶は持たず、必要参照のみ受け取る |
| worker | 実行分散の主機能 | 維持 |
| API | dashboard / task / memory 向け | executor job API 中心に再設計 |

残す:
- worker 関連
- workspace 関連
- runner 関連
- dispatch / lease / ws 監視

薄くする:
- ローカル文脈判断
- inbox 起点のタスク生成
- 単一 memory store 前提

新設:
- `task packet` 受け口
- executor result schema
- local / remote execution policy adapter

### 4.2 `packages/electron-app`

再定義:
- `Local Control Plane Host`

| 項目 | 現状 | 方針 |
|---|---|---|
| 役割 | デスクトップUI / tray | ローカル制御面のホストに昇格 |
| 状態管理 | UI 操作中心 | Router / Crew / Approval / Local memory を保持 |
| サーバー連携 | server URL を受けて表示 | local executor client としても振る舞う |

残す:
- tray
- window 管理
- preload bridge

拡張:
- local store 起動
- connector 認証起点
- work/private/ambiguous の切替と監視
- local coding 補助

### 4.3 `packages/web-app`

再定義:
- `Control Plane UI`

| 項目 | 現状 | 方針 |
|---|---|---|
| 役割 | dashboard / triage / tasks / memory | boundary-aware UI へ再設計 |
| task view | task list 表示 | original + enrichment + evidence 表示 |
| triage | approve/reject/hold | ambiguous review + approval review に拡張 |
| memory | 単一 memory viewer | boundary 別 short/long memory viewer に変更 |

新設:
- Work / Private / Ambiguous 切替
- task evidence view
- approval queue
- dispatch status view

### 4.4 `packages/shared`

再定義:
- `Ambient Agent Domain Model`

| 項目 | 現状 | 方針 |
|---|---|---|
| task schema | markdown task / worker / ws 寄り | ambient task schema を追加 |
| memory schema | 単一 store 前提 | boundary-scoped short/long memory に拡張 |
| worker protocol | 実行分散用 | 維持 |
| agent runner | 実行抽象 | 維持 |

追加すべき型:
- `boundary`
- `connector-capability`
- `ambient-task`
- `task-enrichment`
- `task-evidence`
- `short-term-memory`
- `long-term-memory`
- `task-packet`
- `executor-result`
- `approval-policy`

### 4.5 `packages/ui`

再定義:
- `Control Plane Component Library`

| 項目 | 現状 | 方針 |
|---|---|---|
| 役割 | dashboard 部品 | boundary-aware component 群に拡張 |
| 主な責務 | task / dashboard の表示 | evidence / memory / approval / dispatch の表示 |

---

## 5. モジュール別方針

### 5.1 維持・流用するモジュール

| パス | 方針 | 理由 |
|---|---|---|
| [packages/server/src/worker-client.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/worker-client.ts) | 維持 | remote coding worker にそのまま使える |
| [packages/server/src/worker-main.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/worker-main.ts) | 維持 | worker entrypoint として妥当 |
| [packages/server/src/worker-task-executor.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/worker-task-executor.ts) | 維持 | executor 実装核になる |
| [packages/server/src/workspace-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/workspace-manager.ts) | 維持 | workspace 隔離は必要 |
| [packages/server/src/ws-server.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ws-server.ts) | 維持 | observability に必要 |
| [packages/server/src/api.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/api.ts) | 改修して維持 | executor API に転用可能 |

### 5.2 責務変更するモジュール

| パス | 現状 | 方針 |
|---|---|---|
| [packages/server/src/orchestrator.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/orchestrator.ts) | タスク全体の主制御 | executor orchestration に責務縮小 |
| [packages/server/src/ambient-monitor.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ambient-monitor.ts) | `inbox.txt` 監視 | local connector ingestion へ置換候補 |
| [packages/server/src/task-markdown-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/task-markdown-manager.ts) | task 正本管理 | sidecar/export 用に縮小 |
| [packages/server/src/sqlite-memory-store.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/sqlite-memory-store.ts) | 単一 memory store | boundary 別 memory store 群に分解 |

### 5.3 廃止または縮退候補

| 項目 | 方針 | 理由 |
|---|---|---|
| `inbox.txt` 単独起点の worldview | 縮退 | 多ソース観測に足りない |
| 単一 memory viewer 前提UI | 再設計 | 境界分離に合わない |
| task markdown を唯一の正本とする設計 | 廃止 | enrichment と evidence を管理しきれない |

---

## 6. 新設すべき概念

| 概念 | 置き場所候補 | 目的 |
|---|---|---|
| Router | `packages/electron-app` または新規 local-control package | `work/private/ambiguous` 分類 |
| Work Crew | local-control 側 | 仕事文脈の観測と補足 |
| Private Crew | local-control 側 | 私用文脈の観測と補足 |
| Ambiguous Desk | local-control 側 | 曖昧項目の保留・確認 |
| Connector Capability Model | `packages/shared` | read/draft/write/send の強制 |
| Structured Task Store | local-control 側 | original / enrichment / evidence の正本 |
| Short-term Memory Store | local-control 側 | 直近コンテキスト保持 |
| Long-term Memory Store | local-control 側 | 安定事実保持 |
| Task Packet | `packages/shared` | crew -> executor の契約 |
| Executor Result | `packages/shared` | executor -> crew の契約 |

---

## 7. ディレクトリ再編方針

### 7.1 なるべく維持する構成

現 monorepo は維持してよい。

```text
packages/
  electron-app/
  web-app/
  ui/
  shared/
  server/
```

### 7.2 推奨再解釈

```text
packages/
  electron-app/   # Local Control Plane Host
  web-app/        # Control Plane UI
  ui/             # Control Plane Component Library
  shared/         # Ambient Domain + Executor Contract
  server/         # Shared Coding Executor Server
```

### 7.3 新規 package を切る場合

必要なら以下を検討する。

```text
packages/
  local-control/
  connectors/
```

ただし初期リファクタでは package を増やさず、まず責務の再定義だけを優先してもよい。

---

## 8. 実装順序表

| 順位 | 作業 | 目的 |
|---|---|---|
| 1 | `packages/shared` に新ドメイン型追加 | 境界、task、memory、packet を固定 |
| 2 | `packages/electron-app` 側に local control state を導入 | Router / Crew の土台を作る |
| 3 | text input -> structured task store の導線を作る | text-first input を維持したまま正本を移行 |
| 4 | `packages/server` を executor API 中心に再整理 | server の役割を明確化 |
| 5 | UI を boundary-aware に再設計 | Work / Private / Ambiguous の操作面を整える |
| 6 | read-only connectors を追加 | 実データ観測を始める |
| 7 | local / remote dispatch policy を実装 | Shared Coding Executor を本格運用する |

---

## 9. 最終判断

`refferencies/symphony/` をそのまま製品の中心に据えるのは筋が良くない。

筋が良いのは以下である。

- アンビエント制御面を主役にする
- `refferencies/symphony/` 的な仕組みはコーディング実行基盤に限定して流用する
- Work / Private / Ambiguous を最上位境界として repo 全体の責務を再配置する

この方針であれば、現レポジトリは捨てずに活かせる。
