# Research: Mobile Autonomous Work for Airlock

Status: Draft v1
Date: 2026-05-01
Source: [design-mobile-autonomous-work.md](./design-mobile-autonomous-work.md)
Spec base: [ambient-agent-runtime-spec.md](./ambient-agent-runtime-spec.md)

この文書は `design-mobile-autonomous-work.md` を実装に落とすための事前調査メモである。設計文書の要約ではなく、現行コードベースとの差分・前提・未決事項を整理し、後続の `plan.md` / `todo.md` を組み立てるための土台にする。

旧 Symphony 系研究メモ（Desktop+Tailscale 構成）は git 履歴 `b63d12f` に残る。Airlock リネーム以後の方針に合わせて全面差し替えた。

---

## 1. 調査の目的

設計文書は「スマホから粗い指示を出し、外部 executor で継続実行する」未来像を示す。本調査では次を明らかにする。

- 設計が要求する責務のうち、Airlock 既存コードで満たせる部分はどこか
- 新規に組む必要がある部分はどこか
- 安全境界（Work / Private / Ambiguous）と新しい executor / Obsidian 連携が衝突する箇所はどこか
- MVP 実装順（設計 §11）の各項目の前提・依存・難所は何か

## 2. 設計から抽出した要件

設計の §2 と §3 を、責務単位に再整理した。

### 2.1 Control Plane が持つべき責務

- Task intake（GitHub Issue / Obsidian Inbox / Web UI）
- Policy / Boundary 適用（Work/Private/Ambiguous の固定境界）
- Queue / Run state 管理（11 状態：queued〜done〜cancelled）
- Progress sink（Obsidian Run note 更新）
- Executor router（kind 別 dispatch）
- Heartbeat / stall detection / resume prompt 生成
- Harness レーン分離（自動 merge 禁止、`needs_review` 必須）

### 2.2 Executor 共通インターフェース

設計 §6 の `Executor` 契約：

| メソッド | 役割 | 既存コードに対応物があるか |
|---|---|---|
| `start(req)` | run 開始 | `worker-task-executor.ts` 周辺に近い概念あり |
| `status(runId)` | 現在状態 | `lease-manager.ts` / `task-state.ts` 経由で部分的に表現 |
| `logs(runId, cursor)` | ログ chunk 取得 | Executor ごとの cursor / offset 実装で対応 |
| `resume(runId, prompt)` | 復帰 prompt 投入 | API / executor method は実装済み。自動 resume 運用は継続検証対象 |
| `stop(runId, reason)` | 停止 | 部分的にあるが reason 付き API は要確認 |

`ExecutorKind` は 5 種：`local-process` / `local-tmux` / `ssh-pc` / `exe-dev` / `sprites`。

### 2.3 入力面

- GitHub Issue：`agent:ready` を起点とする label 駆動。Issue 本文は untrusted。
- Obsidian Inbox：`Agent/Inbox/*.md` を front matter 付きで読む。元本文は破壊しない。
- Web UI：スマホ向けに「投入 / 一覧 / 停止 / 再開 / executor 変更 / リンク / blocker」だけに絞る。

### 2.4 Obsidian Run Note

正本ではなく projection。run id ごとに 1 note。`status` / `executor` / `branch` などを front matter に持ち、`# Plan` / `# Progress` / `# Validation` / `# Artifacts` / `# Blockers` を section として更新する。

### 2.5 復旧戦略

- stall 判定基準は 4 つ（heartbeat / log cursor / Codex event / workspace lock 残骸）。
- resume prompt は task packet + 最新 run note + git status + diff summary + log tail + 検証結果 + 停止理由 から再構築する。
- 同じ失敗 3 回で `blocked`、課金/認証/秘密/破壊系は自動継続禁止。

## 3. 現行コードベースの状態

### 3.1 既にあるもの（流用候補）

`packages/shared/src` 観察結果：

- `ambient-task.ts` / `task-packet.ts` / `task-state.ts` — task の domain model はある
- `ambient-routing.ts` / `ambient-control-plane.ts` — control plane 概念の骨格はある
- `boundary.ts` — Work / Private / Ambiguous 境界定義あり
- `worker-protocol.ts` / `executor-result.ts` — worker / executor 結果型はある
- `audit-log.ts` — 監査ログ基盤あり（設計 §9 の harness レーンで再利用可能）
- `inbox-entry.ts` / `task-markdown.ts` — Inbox 取り込みと markdown 変換の素地あり

`packages/server/src` 観察結果：

- `ambient-monitor.ts` / `ambient-router.ts` / `orchestrator.ts` — intake → routing → 実行の流れがある
- `worker-task-executor.ts` / `worker-client.ts` / `worker-registry.ts` / `lease-manager.ts` — 分散ワーカー基盤あり
- `task-lock.ts` / `workspace-manager.ts` — workspace 隔離の仕組みあり
- `sqlite-ambient-store.ts` / `partitioned-ambient-store.ts` — boundary 別 SQLite 物理分離済み
- `connectors/` 配下に Gmail / Slack / Calendar / LINE WORKS / GitHub の source 実装あり

### 3.2 完了後の検証事項

2026-05-02 追記: 下表は調査開始時点の gap 表だった。現在の mobile autonomous TODO は
`tasks/tasks/mobile-autonomous/todo.md` 側で完了整理済み。ここでは実機・長期運用で見る項目だけを残す。

設計 §11 の MVP に対する gap：

| 設計要素 | 現状 | gap |
|---|---|---|
| `Run` domain model | Step 1 で実装済み | 長期運用での lifecycle 監視 |
| `Executor` interface | Step 1 で正式 contract 実装済み。ExecutorRegistry / dispatch service も実装済み | 新 executor 追加時の capability mismatch 検証 |
| `ProgressSink` | Step 1 で抽象、`ProgressFanout` / `ProgressEventStoreSink` 実装済み | GitHub sink は optional projection として保留 |
| `ObsidianProgressSink` | Step 2 で MVP 実装済み。event history からの rebuild も実装済み | 実 vault smoke と sync 競合の運用検証 |
| `RunStore` | interface / SQLite 実装済み | 本番データ量での query / retention 検証 |
| `ProgressEventStore` | interface / append-only SQLite 実装済み | 長期 retention policy の決定 |
| `SshPcExecutor` | 実装済み | 実 SSH ホストでの e2e smoke |
| `ExeDevExecutor` | SSH 操作面 delegating executor として実装済み | Work boundary 解放は secret 境界確定まで禁止 |
| `SpritesExecutor` | 実装済み | 課金監視と checkpoint 運用の実機検証 |
| `LocalTmuxExecutor` | MVP スコープ外として保留 | 既存 scripts 移行需要が出た時に再検討 |
| GitHub Issue intake (label 駆動) | `agent:ready` intake mapper 実装済み | GitHub polling / write-back policy は運用判断待ち |
| Stall detection / resume prompt | run stall detector / resume prompt composer / resume API 実装済み | 自動 resume の 3-strike 運用試験 |
| Harness レーン分離 | intake 正規化、policy enforcement、audit、UI/Obsidian 表示まで実装済み | auto-merge 禁止の外部連携 smoke |
| スマホ向け Web UI | mobile control view 実装済み | 実スマホ viewport / LAN 運用での追加検証 |

## 4. 衝突と難所

### 4.1 境界 × 外部 executor

`CLAUDE.md` の原則「コーディング実行基盤は共有してよいが、記憶・権限・認証は共有しない」と、設計 §6.2（exe.dev）/ §6.4（Sprites.dev）はテンションがある。

- exe.dev / Sprites に渡す task packet から、boundary 越境する secret / connector token を必ず除外する必要がある
- Work boundary タスクを exe.dev / Sprites に送る場合の secret injection 境界（設計 §12 の未決事項）が定義されるまで、これらの executor は Private 限定で MVP を進めるべき

### 4.2 Obsidian の更新者問題

- 現状 `inbox.txt` は単一書き込み者パターン
- Run note は Airlock が継続的に書き換える。人間の手編集と Airlock の追記が衝突する可能性
- 元 task 本文の保持原則（設計 §7.3）と front matter / progress 更新の境界をどう描くか要設計

### 4.3 untrusted Issue 本文

- GitHub Issue 本文は信頼しない（設計 §5.1）
- 既存 `prompt-builder.ts` がどの程度 sanitize しているか要確認
- SSH executor で workspace path や branch 名に Issue 由来文字列を直接展開しないこと（設計 §6.1）が安全境界として効く

### 4.4 自分の PC を control plane にする前提

設計 §10.1 は「常時稼働 PC を Local Control Plane にする」が推奨構成。これは：

- スマホからのアクセス経路が必要（Tailscale 等）
- スリープ制御・電源管理が運用前提
- Obsidian vault のローカル sync が前提

開発機が MacBook 中心なら、Mac mini / 小型 Linux サーバーへの常駐は別途準備が必要。

## 5. 既存実装と設計の整合チェック

`ambient-agent-runtime-spec.md` を正本とした上で、本設計が追加するのは「実行先と入力面の拡張」と「自律復旧」である。spec の中核（境界、enrichment 別管理、送信自動化禁止）と矛盾しないかを各実装時に再検証する。

特に注意すべき項目：

- spec §16「抽象化方針」と本設計 §6「Executor 抽象」が同じ抽象点を指しているか
- spec §11.4「長期メモリ昇格は人間承認」と本設計 §8.4「blocked への自動降格」が同じ承認 UI を共有できるか
- spec §6.4「監査ログの分離」と本設計 §9「Harness レーン」の `needs_review` が監査ログ上で識別可能か

## 6. 未決事項（設計 §12 + 本調査で発見した点）

設計由来：

- exe.dev の操作面（API / CLI / SSH のいずれか）
- Obsidian vault の同期方式（local file sync vs Git repo）
- GitHub Issue への progress 反映方式（comment vs PR/Obsidian link のみ）
- スマホ Web UI の公開方式（LAN/VPN 限定 vs 認証付き tunnel）
- Work / Private で executor pool を共有する場合の secret injection 境界

本調査で追加：

- 起動時 replay / projection rebuild の idempotency をどの層で保証するか
- `ProgressFanout` の default failure policy を本番構成で fail-fast のままにするか、sink ごとに best-effort を選ぶか
- Harness タスクの判別を `kind` field にするか、`agent:harness` label に依存するか
- `LocalTmuxExecutor` を本当に MVP に含めるか（既存 scripts 移行の必要性次第）
- 既存 `worker-task-executor.ts` を `LocalProcessExecutor` として再ラップする方針か、置き換える方針か

## 7. 想定リスク

- Executor 抽象を後付けにすると `worker-*.ts` 系との二重表現になる。早期に共通契約を引く必要がある。
- Obsidian Run note の書き換え頻度が高すぎると vault sync の競合を誘発する。debounce / batch 戦略が必要。
- SSH executor が Issue 由来文字列を shell に渡すと command injection になる。allowlist 化された path / branch 命名規則が必須。
- exe.dev / Sprites を Work 境界に解放すると secret 越境のリスクが残る。MVP では明示的に禁止する。
- 自律 resume を強くしすぎると「壊れた状態を維持し続ける」ループに入る。3-strike rule（設計 §8.4）の運用試験が必要。

## 8. 次ステップ

1. `tasks/tasks/mobile-autonomous/todo.md` は 2026-05-02 時点で未チェックなし。
2. 次の実装候補は、新しい spec 差分または実機 smoke で発見された gap に限定する。
3. Worker 管理 UI、provider/model 編集 UI、Connector secret 入力 UI は、現仕様の中核ではなく UX 改善として保留する。

## 9. 参考

- 設計: [design-mobile-autonomous-work.md](./design-mobile-autonomous-work.md)
- 仕様正本: [ambient-agent-runtime-spec.md](./ambient-agent-runtime-spec.md)
- 抽象化方針表: [refactor-policy-table.md](./refactor-policy-table.md)
- 実装履歴: [TODO.md](./TODO.md)
