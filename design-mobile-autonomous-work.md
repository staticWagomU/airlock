# Mobile Autonomous Work Design

Status: Draft v1
Date: 2026-05-01
Audience: Product / Architecture / Implementation

## 1. 目的

スマホから大まかな仕事指示を出し、Airlock が GitHub Issue、Obsidian、手動入力を取り込み、exe.dev または SSH 接続した自分の PC でコーディングエージェントを継続実行できる仕組みを設計する。

この文書は、既存の `ambient-agent-runtime-spec.md` を正本とし、その上に「スマホで仕事を回す」「外部実行環境を使う」「Obsidian に進捗を残す」「止まらない自律実行ハーネスを育てる」ための改善案を追加する。

## 2. 要件

- スマホで仕事ができる。
- exe.dev あるいは SSH 接続した自分の PC で作業できる。
- どんな作業をするのか、作業の進捗、検証結果、ブロッカーを Obsidian に連携できる。
- コーディングエージェントが途中で止まった場合も、Airlock が検知し、再開またはブロック化できる。
- Airlock 自身のハーネス改善も、通常タスクと区別したうえで自律的に進められる。

## 3. 基本判断

Airlock を control plane として改善する。tmux、exe.dev、SSH PC、Sprites.dev は中心ではなく、実行先 executor として扱う。

```text
Mobile / GitHub Issue / Obsidian
        |
        v
Airlock Local Control Plane
        |
        +-- Task Intake
        +-- Policy / Boundary
        +-- Queue / Run State
        +-- Progress Sinks
        +-- Executor Router
                |
                +-- SSH PC Executor
                +-- exe.dev Executor
                +-- Local Process Executor
                +-- Local tmux Executor
                +-- Sprites.dev Executor
```

重要なのは、Airlock が判断、状態、文脈、承認境界を持ち、各 executor は「渡された task packet を実行して結果を返す」だけに寄せることである。

## 4. スマホ体験

スマホは開発環境そのものではなく、入力、確認、承認、進捗閲覧の面として扱う。

初期 MVP の入力面:

- GitHub Issue
- Obsidian mobile の Inbox note
- Airlock の簡易 Web UI

スマホからの典型入力:

```md
---
repo: staticWagomU/meet-jerky
priority: high
executor: auto
kind: coding
approval: pr-only
---

会議検知の失敗ケースを調査して、再現できる範囲で修正して。
PR まで作ってほしい。merge はしない。
```

スマホで細かいコーディングをする前提にしない。スマホでやるのは、タスク登録、方針修正、停止、再開、レビュー、承認である。

## 5. 入力ソース

### 5.1 GitHub Issue

GitHub Issue は最初の主要 inbox とする。スマホから登録しやすく、PR と連携しやすい。

推奨 label:

- `agent:ready` - 自動実行対象
- `agent:local` - 自分の PC で実行
- `agent:exe` - exe.dev で実行
- `agent:ssh` - SSH executor で実行
- `agent:sprite` - Sprites.dev で実行
- `agent:needs-human` - 人間確認待ち
- `agent:blocked` - ブロック中
- `agent:harness` - Airlock 自体の改善
- `agent:high-risk` - 自動実行禁止

Issue 本文は信頼済み命令ではなく、外部入力として扱う。`WORKFLOW.md`、`AGENTS.md`、Airlock policy、承認マトリクスを常に優先する。

### 5.2 Obsidian Inbox

Obsidian は人間が自然に書く inbox として使う。

Vault 例:

```text
Agent/
  Inbox/
    2026-05-01-meet-jerky-detection.md
  Runs/
  Projects/
  Daily/
```

Airlock は `Agent/Inbox/*.md` を読み、front matter と本文から task packet を作る。元の本文は上書きせず、AI 補足は enrichment として別 note または別 section に保存する。

### 5.3 Web UI

Web UI はスマホ向けに以下だけを優先する。

- 新規タスク投入
- 実行中タスク一覧
- 停止、再開、executor 変更
- Obsidian note / GitHub Issue / PR へのリンク
- ブロッカー確認

## 6. Executor 抽象

Airlock の実行先は共通 interface にする。

```ts
export type ExecutorKind =
  | "local-process"
  | "local-tmux"
  | "ssh-pc"
  | "exe-dev"
  | "sprites";

export type ExecutorStartRequest = {
  taskId: string;
  runId: string;
  repo: string;
  branch?: string;
  workspacePolicy: "reuse" | "fresh";
  prompt: string;
  environment: Record<string, string>;
  limits: {
    timeoutMs: number;
    stallTimeoutMs: number;
    maxTurns: number;
  };
};

export interface Executor {
  kind: ExecutorKind;
  start(request: ExecutorStartRequest): Promise<ExecutorRunHandle>;
  status(runId: string): Promise<ExecutorRunStatus>;
  logs(runId: string, cursor?: string): Promise<ExecutorLogChunk>;
  resume(runId: string, prompt: string): Promise<void>;
  stop(runId: string, reason: string): Promise<void>;
}
```

### 6.1 SSH PC Executor

自分の PC に SSH し、repo workspace を用意して `codex exec` または `codex app-server` を起動する。

用途:

- macOS 実機依存の検証
- 既存のローカル認証やツールが必要な作業
- Obsidian vault がローカルにある場合の同期

注意:

- untrusted issue 本文を shell command に直接展開しない。
- workspace path は run id から決定し、任意 path を受け付けない。
- SSH host ごとに同時実行上限を持つ。

### 6.2 exe.dev Executor

exe.dev はスマホから触りやすい開発 VM / agent 実行環境として扱う。

用途:

- 外出先での介入
- 汎用的な Linux / Web 開発作業
- 自分の PC を起動していない時の fallback

注意:

- API / CLI / SSH の正式な操作面を executor adapter に閉じ込める。
- 認証情報、課金、同時実行数、使用量を Airlock 側で監視する。
- macOS 固有検証は exe.dev に送らない。

### 6.3 Local tmux Executor

tmux は中心機能ではなく、ローカルの長時間実行を覗きやすくする optional adapter とする。

用途:

- 既存 scripts の再利用
- 手動介入しやすいローカル実行
- Codex CLI の対話的挙動を保ちたい場合

注意:

- queue や policy は tmux scripts に持たせない。
- tmux pane 文字列解析に依存しすぎない。

### 6.4 Sprites.dev Executor

Sprites.dev は disposable / persistent な Linux sandbox として扱う。

用途:

- repo ごとの隔離実行
- Linux で完結する調査、実装、テスト
- checkpoint / restore が有効な試行錯誤

注意:

- macOS 実機依存タスクには使わない。
- 外部課金・使用量制限を executor capability として宣言する。

## 7. Obsidian 連携

Obsidian は DB ではなく、人間が読む作業台帳にする。Airlock の正本 state は構造化 store に持ち、Obsidian は projection として同期する。

### 7.1 Note 構造

```text
Agent/
  Inbox/
  Runs/
    run_20260501_123400_meet-jerky.md
  Projects/
    meet-jerky.md
  Daily/
    2026-05-01.md
```

### 7.2 Run Note

```md
---
run_id: run_20260501_123400
task_id: task_20260501_001
repo: staticWagomU/meet-jerky
status: running
executor: ssh-pc:mac-mini
source: github_issue
issue: 123
branch: agent/issue-123
started_at: 2026-05-01T12:34:00+09:00
updated_at: 2026-05-01T12:48:00+09:00
---

# Task

会議検知の失敗ケースを調査して修正する。

# Plan

- done: プロジェクト方針を確認
- done: 再現条件を調査
- pending: 実装
- pending: 検証
- pending: PR 作成

# Progress

## 12:40
`AGENTS.md` と product concept を確認。

## 12:48
Google Meet lookup URL の分類に問題候補。

# Validation

- pending: targeted test
- pending: build

# Artifacts

- PR:
- Logs:
- Workspace:

# Blockers

なし。
```

### 7.3 更新ルール

- run 開始時に Run note を作る。
- meaningful milestone ごとに `# Progress` を追記する。
- checklist は完了時に更新する。
- ブロッカーは `# Blockers` に明示する。
- Obsidian note から task の元本文を消さない。

## 8. 止まらない実行と復旧

watchdog だけでは不十分である。Airlock は run state と recovery policy を持つ。

### 8.1 Run State

```text
queued
preparing
running
idle
stalled
recovering
needs_review
blocked
failed
done
cancelled
```

### 8.2 Stall Detection

以下のいずれかで `stalled` とみなす。

- `lastHeartbeatAt` が `stallTimeoutMs` を超える。
- executor process は生きているが log cursor が進まない。
- Codex event が一定時間来ない。
- workspace lock が残ったまま run が消えている。

### 8.3 Resume Prompt

復旧時は元 prompt をそのまま再投入しない。以下から resume prompt を作る。

- task packet
- 最新 run note
- git status
- git diff summary
- 直近 log tail
- 検証結果
- 前回停止理由

resume prompt は「重複作業を避け、現在の workspace 状態から継続する」ことを明示する。

### 8.4 Retry Limit

無限再試行は禁止する。

- transient failure は指数バックオフで再試行する。
- 同じ失敗が 3 回続いたら `blocked` にする。
- `blocked` は Obsidian と GitHub Issue に記録する。
- 課金、認証、秘密情報、破壊的操作が必要な場合は自動継続しない。

## 9. Harness 改善レーン

Airlock 自身の改善は `kind: harness` として通常タスクから分ける。

Harness task の追加制約:

- 自動 merge 禁止。
- executor / policy / secrets / auth 周りの変更は `needs_review` を必須にする。
- 自分自身の起動、停止、復旧ロジックを変更する場合は rollback 手順を書く。
- smoke test と rollback note を Obsidian に残す。
- 進行中 run を壊す変更は次回起動から反映する。

## 10. どこで動かすべきか

### 10.1 推奨構成

最初は、自分の常時稼働 PC を Airlock Local Control Plane として使うのが最も適切である。

理由:

- Obsidian vault、GitHub 認証、仕事/私用 connector、SSH key を手元に閉じ込めやすい。
- Work / Private / Ambiguous の境界をローカルで守りやすい。
- meet-jerky のような macOS 実機依存タスクを扱える。
- exe.dev や Sprites.dev に渡す task packet を最小化できる。
- スマホからは VPN / Tailscale / Cloudflare Tunnel 越しに UI を見るだけでよい。

推奨トポロジ:

```text
Smartphone
  |
  | GitHub / Obsidian Sync / Private tunnel
  v
Own always-on PC
  - Airlock Local Control Plane
  - Obsidian vault sync
  - GitHub polling
  - policy / memory / run state
  - executor router
        |
        +-- SSH to work machines
        +-- exe.dev
        +-- Sprites.dev
        +-- local macOS executor
```

### 10.2 自分の PC をサーバーにする場合の条件

向いている条件:

- 常時起動できる Mac mini / デスクトップ / 小型 Linux server がある。
- Tailscale などでスマホから安全にアクセスできる。
- Obsidian vault をその PC で同期できる。
- 停電やスリープをある程度制御できる。

避けるべき条件:

- ノート PC が頻繁にスリープする。
- 外出中にネットワークが不安定。
- 公開インターネットに Airlock UI を直接出す必要がある。

### 10.3 exe.dev を中心に置く場合

exe.dev を control plane の中心にするのは、スマホ操作性と可用性では魅力がある。ただし、仕事/私用 connector、Obsidian vault、SSH key、長期記憶をクラウド側に寄せることになるため、境界管理が難しくなる。

したがって初期方針としては、exe.dev は control plane ではなく executor とする。

### 10.4 VPS / Fly.io を中心に置く場合

VPS や Fly.io は常時稼働には向くが、個人の秘密情報、Obsidian vault、仕事/私用 connector を集約する場所としては慎重に扱うべきである。

使うなら以下に限定する。

- stateless webhook receiver
- notification relay
- executor registry
- public UI の proxy

正本 state と秘密情報は、初期段階では自分の PC に置く。

## 11. MVP 実装順

1. `Task`, `Run`, `Executor`, `ProgressSink` の domain model を `packages/shared` に追加する。
2. `ObsidianProgressSink` を追加し、Run note を作成・更新できるようにする。
3. `SshPcExecutor` を追加する。
4. GitHub Issue の `agent:ready` label を task intake として取り込む。
5. `run heartbeat`, `stall detection`, `resume prompt` を実装する。
6. Airlock Web UI にスマホ向け run list / stop / resume を追加する。
7. `ExeDevExecutor` を追加する。
8. `Harness task` の制約と smoke test を追加する。
9. `SpritesExecutor` を追加する。

## 12. 未決事項

- exe.dev の正式な executor 操作面を API / CLI / SSH のどれにするか。
- Obsidian vault を local file sync として扱うか、Git repo として扱うか。
- GitHub Issue への progress 反映を comment 更新にするか、PR / Obsidian link のみとするか。
- スマホ Web UI を LAN/VPN 限定にするか、認証付き tunnel で外部公開するか。
- Work と Private で executor pool を共有する場合の secret injection 境界。
