# Mobile Autonomous Work TODO

Status: Draft
Date: 2026-05-01
Sources:

- `research.md`
- `plan.md`
- `tasks/mobile-autonomous-step1.md`
- `tasks/mobile-autonomous-step2.md`

この TODO は Mobile Autonomous Work の実装候補を、実装順に並べ直した履歴である。
`ambient-agent-runtime-spec.md` の Work / Private / Ambiguous 境界、元タスク文面保持、外部コミュニケーション自動送信禁止を前提にする。

## 現状

完了済み:

- Step 1: Domain model
  - `AmbientTask.kind`
  - `Run`
  - `RunState`
  - `Executor` interface
  - `ProgressSink` interface
- Step 2: `ObsidianProgressSink` MVP
  - Run note 生成・更新
  - front matter / section 更新
  - same-run queue / debounce batch / atomic write
  - path safety
  - status 巻き戻り防止

2026-05-02 時点で完了済みの中核:

- 実 Executor 実装
- run state の lifecycle 配線
- task intake の GitHub Issue / Obsidian Inbox / mobile Web UI
- stall detection / resume / replay
- harness レーンの policy enforcement
- exe.dev / Sprites executor

継続検証:

- 実 vault / 実 SSH / 実スマホ操作の e2e

## P0: 作業前の環境・基盤整理

### 0.1 テスト実行環境を安定化する

- [x] `pnpm` を通常 PATH から実行できるようにする、またはリポジトリ標準の Node 実行方法を文書化する
- [x] `better-sqlite3` native binding 不在を解消する
- [x] `pnpm -w test` または代替コマンドの baseline を取り直す
- [x] 既存の `ambient-memory-service` 系 failure を確認し、Mobile Autonomous Work と無関係なら known failure として分離する

メモ:

- 2026-05-01: `pnpm` は通常 PATH になし。bundled Node の `PATH=/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH` と `node_modules/.bin/vitest` / `node_modules/.bin/tsc` で代替検証。
- 2026-05-01: 標準の代替実行方法を `tasks/tasks/mobile-autonomous/development-environment.md` に文書化。
- 2026-05-01: `better-sqlite3` は package 直下で `prebuild-install` を実行し `build/Release/better_sqlite3.node` を復旧。SQLite 追加テストは native binding 不在で落ちない状態を確認。
- 2026-05-01 baseline: `node_modules/.bin/vitest run --project shared --project server` は 103 files 中 101 passed / 2 failed、1523 tests 中 1515 passed / 8 failed。失敗は `ambient-memory-service.test.ts` 6 件と `ambient-store.test.ts` 2 件で、Mobile Autonomous Work の追加範囲とは無関係。

受け入れ条件:

- 新規変更の regression 判定に使える baseline がある
- SQLite 系 test が native binding 不在で落ちない

### 0.2 Mobile Autonomous Work の正本 TODO を更新対象にする

- [x] `plan.md` の Step 2 を完了済みに更新する
- [x] `research.md` の gap 表を現状に合わせる
- [x] 今後の個別 step task は `tasks/tasks/mobile-autonomous/step-*.md` に置く方針に統一する

メモ:

- 既存の `tasks/mobile-autonomous-step1.md` / `tasks/mobile-autonomous-step2.md` は履歴資料として残す。
- 以後の新規 step task は `tasks/tasks/mobile-autonomous/step-*.md` に置く。

受け入れ条件:

- 古い gap 表が、Step 1/2 の実装前状態に見えない
- 次の作業者がこの TODO から着手順を判断できる

## P1: Run Store / Progress Pipeline

### 1.1 Run の永続 store を追加する

- [x] `RunStore` interface を定義する
- [x] SQLite 実装を追加する
- [x] boundary ごとの storage namespace を分離する
- [x] `Run` と `AmbientTask` の 1:N 関係を query できるようにする
- [x] `lastHeartbeatAt` / `executorRunHandle` / `lastFailureReason` を更新できるようにする

受け入れ条件:

- run を create / update / get / listByTask / listActive できる
- Work / Private / Ambiguous の storage 越境が起きない

### 1.2 Progress event 履歴 store を追加する

- [x] `ProgressEventStore` interface を定義する
- [x] event append-only の SQLite 実装を追加する
- [x] `runId` / `taskId` / `emittedAt` で query できるようにする
- [x] `ProgressSink.emit` と event 履歴 append の順序を決める

メモ:

- event 履歴 append は `ProgressEventStoreSink` として `ProgressSink` に適合させる。
- Obsidian projection と併用する場合は `ProgressFanout` の sink 順で順序を明示する。

受け入れ条件:

- run note を event 履歴から再構築できるだけの情報が残る
- `audit-log` を run-level progress 履歴として誤用しない

### 1.3 ProgressFanout を追加する

- [x] 複数 `ProgressSink` に fanout する adapter を追加する
- [x] 片方の sink failure が全体を止めるか、best-effort にするか policy を決める
- [x] Obsidian sink と ProgressEventStore sink を同時利用できるようにする

受け入れ条件:

- 1 回の progress emit で Obsidian projection と内部履歴が両方更新される
- failure policy が test で固定されている

### 1.4 起動時 replay / projection rebuild を追加する

- [x] active run を RunStore から列挙する
- [x] event 履歴から Obsidian Run note を rebuild する
- [x] 既存 note の `# Task` を破壊しない
- [x] replay 中に重複 append が起きない idempotency を保証する

メモ:

- `ObsidianProgressSink.rebuildRun(events)` は projection section をリセットして event history を再適用する。
- `rebuildActiveRunProjections` は boundary ごとの active run だけを rebuild する。

受け入れ条件:

- Airlock 再起動後に進行中 run の Obsidian note が復元される
- Step 2 で後続送りにした `2.10` が完了する

## P1: SshPcExecutor

### 2.1 SSH 接続設定 model を追加する

- [x] host / user / port / identity / workspaceRoot / maxConcurrentRuns を持つ設定型を追加する
- [x] Work / Private で利用可能 host を policy として分離する
- [x] ambiguous boundary は executor dispatch 不可にする

メモ:

- `sshPcExecutorHostConfigSchema` / `sshPcExecutorConfigSchema` と `evaluateSshPcDispatchPolicy` を追加。

受け入れ条件:

- executor config が schema validation される
- boundary policy 違反が dispatch 前に拒否される

### 2.2 SSH コマンド実行基盤を追加する

- [x] shell 文字列連結ではなく argv ベースまたは厳密 quote で実行する
- [x] timeout / cancellation を扱う
- [x] stdout / stderr / exit code を構造化して返す
- [x] remote host fingerprint / known_hosts の扱いを決める

メモ:

- `SshCommandRunner` を追加。local spawn は argv、remote command は POSIX single quote で厳密 quote。
- known_hosts は既定 `StrictHostKeyChecking=yes`、必要時のみ `accept-new` と `UserKnownHostsFile` を明示する。
- SSH 失敗時の `Run.lastFailureReason` 反映は `SshPcExecutor.start` / lifecycle 配線で実施する。

受け入れ条件:

- Issue 由来文字列を command injection に使えない
- SSH 失敗時に failure reason が Run に残る

### 2.3 remote workspace manager を追加する

- [x] run id から安全な workspace path を決める
- [x] repo clone / fetch / checkout を実装する
- [x] branch 名 allowlist を実装する
- [x] workspace cleanup / reuse policy を実装する

メモ:

- `SshRemoteWorkspaceManager` を追加。workspace path は `workspaceRoot/runs/<runId>` のみから算出し、repo / branch 由来文字列を混ぜない。

受け入れ条件:

- 不正な branch / path が拒否される
- workspace path が run id 以外の入力に汚染されない

### 2.4 `SshPcExecutor.start` を実装する

- [x] `ExecutorStartRequest` を受け取り run を remote で開始する
- [x] `codex exec` または `codex app-server` の起動方式を決める
- [x] executorRunHandle を発行・保存する
- [x] runStarted / progressAppended を emit する

メモ:

- MVP は `codex exec --json` を prompt file stdin で起動し、remote pid / log / prompt を `.airlock/runs/<runId>/` に保存する。
- `SshPcExecutor.start` は queued run を preparing → running に進め、`ssh-pc://<hostId>/<runId>` handle を保存する。

受け入れ条件:

- ローカル MacBook または Mac mini を SSH 先にして `start` が通る
- run note に executor / branch / started_at が残る

### 2.5 `status` / `logs` / `resume` / `stop` を実装する

- [x] remote process の生死を status に変換する
- [x] cursor 付き log tail を実装する
- [x] resume prompt 投入方式を決める
- [x] stop reason を記録して remote process を止める

メモ:

- `status` は remote pid に `kill -0` を当て、running heartbeat または failed reason に変換する。
- `logs` は byte offset cursor で remote log を読む。
- `resume` は `codex exec --resume` を別 prompt file から再投入する。
- `stop` は stop reason を remote file に残し、pid を kill して RunStore を `cancelled` に進める。

受け入れ条件:

- `start → status → logs → stop` の manual e2e が通る
- resume が少なくとも smoke test で 1 回成功する

## P1: Executor Router / Run Lifecycle 配線

### 3.1 ExecutorRegistry を追加する

- [x] `ExecutorKind` から executor 実装を解決する registry を追加する
- [x] boundary / capability / availability を dispatch 前に確認する
- [x] executor 未登録時の error を定義する

メモ:

- `ExecutorRegistry.resolve` は executor 本体または blocked reason を返す。`ambiguous`、未登録、boundary 不許可、availability 不可を dispatch 前に拒否する。

受け入れ条件:

- `ssh-pc` を registry から起動できる
- `exe-dev` / `sprites` 未登録時に明確な blocked reason が出る

### 3.2 Orchestrator から Executor interface を使う経路を追加する

- [x] 既存 worker-task-executor 経路と新 Executor 経路の切り替え条件を決める
- [x] task packet から `ExecutorStartRequest` を作る mapper を追加する
- [x] RunStore に queued / preparing / running / terminal state を反映する
- [x] ProgressSink に lifecycle event を emit する

メモ:

- `buildExecutorStartRequestFromTaskPacket` を追加。repo / branch は `packet.repo` だけから取得し、prompt content から推測しない。
- `SshPcExecutor` 単体では RunStore と ProgressSink に lifecycle を反映済み。後続で Orchestrator の切り替え条件と配線も完了。
- `ExecutorDispatchService` を追加。明示 `executorKind` がある task packet は新 Executor 経路へ送り、未登録 executor は blocked reason を返す。

受け入れ条件:

- task から run が作られ、executor が起動し、run note に進捗が出る
- 既存 worker 経路に regression がない

### 3.3 LocalProcessExecutor adapter を別ストリームとして設計する

- [x] Step 1.6 の 6 gaps を前提に adapter 設計を書く
- [x] run registry / log buffer / resume strategy を持つ adapter の責務を分ける
- [x] MVP に含めるか Step 9 後に送るか判断する

メモ:

- `tasks/tasks/mobile-autonomous/step-local-process-executor.md` に設計を記録。
- MVP では実装しない。SshPcExecutor e2e / intake 配線後に再評価する。

受け入れ条件:

- 既存 `worker-task-executor` を薄い wrapper にしない方針が維持される

## P1: GitHub Issue Intake

### 4.1 GitHub connector の現状確認

- [x] GitHub Issue source / credential / polling 実装の有無を確認する
- [x] なければ GitHub Issue connector を追加する
- [x] `agent:ready` label polling の最小 API を決める

メモ:

- `GitHubIssueSource.listReadyIssues` を追加。repo ごとに `agent:ready` の open Issue を列挙し、Pull Request は除外する。
- GitHub credential は `AIRLOCK_GITHUB_TOKEN` / 任意 `AIRLOCK_GITHUB_API_BASE` から `github-primary` として登録する。
- ここで完了したのは source / credential / list API まで。常駐 polling service と queue 投入は 4.2 以降で実装する。

受け入れ条件:

- repo ごとに ready Issue を列挙できる

### 4.2 label → task / executor / policy mapping を実装する

- [x] `agent:ready` を task intake trigger にする
- [x] `agent:harness` を `kind: harness` に map する
- [x] `agent:high-risk` を自動実行不可にする
- [x] executor 指定 label を定義する
- [x] Work / Private / Ambiguous の境界決定ルールを定義する

メモ:

- `mapGitHubIssueLabels` を追加。`agent:ready`、`agent:harness`、`agent:high-risk`、`agent:work`、`agent:private`、`agent:executor:*` を task/executor/policy mapping に正規化する。
- boundary label がなければ `ambiguous` とし、approval は `needs_review` にする。
- high-risk は `needs_review` と blocked reason に落とす。後続で ready Issue の AmbientTask 保存も実装済み。

受け入れ条件:

- ready Issue が queue に入る
- high-risk Issue は人間承認待ちになる
- ambiguous Issue は executor dispatch されない

### 4.3 Issue 本文 sanitizer を強化する

- [x] `prompt-builder.ts` の現状 sanitize を確認する
- [x] Issue body を prompt content と metadata に分ける
- [x] branch / path / command に Issue body を直接使わない test を追加する
- [x] prompt injection 対策として system policy と user body の境界を明確にする

メモ:

- `buildGitHubIssueIntake` を追加。Issue body は `AmbientTask.original.text`、GitHub source/ref/link は metadata/evidence、dispatch 用 `repoPath` / `branch` は `dispatchDefaults` として分離する。
- branch は Issue number だけから `agent/issue-<number>` を生成し、Issue body の `@repo:` や shell 風文字列は使わない。
- `PromptBuilder` に `task_user_content` block を追加。user-provided task text は `<user_task_content>` 内に隔離し、default Orchestrator prompt もこの block を使う。

受け入れ条件:

- 悪意ある Issue body で remote command / path / branch が汚染されない

### 4.4 Issue status feedback を設計する

- [x] GitHub Issue へ progress を comment するか、Obsidian / PR link のみ貼るか決める
- [x] Work communication の自動送信境界と矛盾しない policy を定義する
- [x] 自動 comment する場合は draft / read / send 境界を明確にする

メモ:

- `tasks/tasks/mobile-autonomous/step-github-issue-feedback.md` に方針を記録。
- MVP は自動 Issue comment ではなく、local progress link と draft comment 生成に留める。GitHub への投稿は明示的な人間操作または将来の明示承認フローに限定する。
- GitHub write credential は local control plane 側に閉じ、remote executor へ渡さない。

受け入れ条件:

- GitHub Issue 側から run / PR / Obsidian note へ辿れる、またはそのための draft comment が生成され人間承認待ちになる
- Work 側の外部コミュニケーション自動送信禁止に反しない

## P1: Obsidian Inbox Intake

### 5.1 Inbox note parser を追加する

- [x] `Agent/Inbox/*.md` を読む parser を追加する
- [x] front matter から source / boundary hint / executor hint / repo / branch を読む
- [x] body を元タスク本文として保持する
- [x] parse failure を Ambiguous に送る

メモ:

- `parseObsidianInboxNote` を追加。Markdown body を `InboxEntry.raw` / `description` として保持し、front matter は hints として分離する。
- `boundary` / `boundary_hint`、`executor_kind` / `executor`、`repo`、`branch`、`source`、`title` を読む。
- YAML parse failure は `ok: false` で返し、`boundaryHint: "ambiguous"` に落とす。ファイル監視・processed marker は 5.2 で扱う。

受け入れ条件:

- Obsidian mobile で作った note が task になる
- 元本文が task original と Run note `# Task` に保持される

### 5.2 Inbox watcher / polling を追加する

- [x] local file sync 前提で watcher または polling を実装する
- [x] processed marker をどう持つか決める
- [x] 人間が note を編集している途中の partial read を避ける

メモ:

- `readObsidianInboxNotes` を追加。`Agent/Inbox` 相当の directory から `.md` のみを読み、隠しファイルと非 Markdown を除外する。
- processed marker は front matter の `airlock_processed_at` / `processed_at` とする。既定では processed note を reader から除外し、必要時のみ `includeProcessed` で含める。
- `markObsidianInboxNoteProcessed` を追加。callback 成功後に processed marker を書き込める。
- `readObsidianInboxNotes(..., { stableReadMs })` は size / mtime が安定した note だけを読む。
- `ObsidianInboxMonitor` を追加。polling で未処理 note を検出し、取り込み成功後だけ processed marker を書く。

受け入れ条件:

- 同じ Inbox note が重複 task 化されない
- Obsidian sync 中の一時状態で壊れない

## P1: Stall Detection / Resume

### 6.1 stall 判定を Run 単位に移す

- [x] 既存 `orchestrator` / `reconciliation-engine` の task-level stall を棚卸しする
- [x] heartbeat / log cursor / Codex event / workspace lock の 4 条件を Run 単位で定義する
- [x] `stalled` / `recovering` / `blocked` の transition を RunStore に反映する

メモ:

- 既存 `ReconciliationEngine` は `RunningEntry.liveSession.lastAgentTimestamp` ベースで task-level stall を cancel/retry する。新 Executor 経路の RunStore 正本とは未接続だった。
- `RunActivitySnapshot` と `detectAndMarkStalledRuns` を追加。heartbeat / log cursor / Codex event / workspace lock の最新 activity を Run 単位で評価する。
- `running` / `idle` の active run が timeout を超えた場合、RunStore 上で `stalled` に遷移し、failure reason を残す。
- `stalled` / `recovering` / `blocked` の状態と transition は既存 `run-state.ts` に定義済み。今回の追加は RunStore への反映経路。

受け入れ条件:

- 意図的に heartbeat を止めた run が `stalled` になる
- task-level cancel だけでなく run-level recovery に進める

### 6.2 resume prompt composer を追加する

- [x] task packet
- [x] latest Run note
- [x] git status
- [x] diff summary
- [x] log tail
- [x] validation result
- [x] stopped reason
- [x] attempt history

上記を入力にして、resume prompt を合成する。

メモ:

- `composeResumePrompt` を追加。再開に必要な context を明示入力だけから合成する。
- Work / Private memory や connector credential は暗黙に参照せず、external communication は禁止文言として固定する。

受け入れ条件:

- 再開に必要な最小文脈が prompt に入る
- Work / Private の記憶・認証が混ざらない

### 6.3 3-strike blocked policy を実装する

- [x] 同じ failure signature の定義を決める
- [x] attempt count を RunStore または recovery store に保存する
- [x] 3 回目で `blocked` に遷移する
- [x] `# Blockers` と UI に blocked reason を出す

メモ:

- `failureSignatureForRun` を追加。数値・timestamp・commit hash などの揺れる値を正規化して同一 failure を数える。
- `applyThreeStrikeBlockedPolicy` を追加。RunStore の `listByTask` から同一 failure signature の attempt count を算出し、3 回目の `failed` run を `blocked` に遷移させる。
- Obsidian Run note の `# Blockers` は `blockerSet` と `runFinished(finalState: "blocked", reason)` で出力済み。
- dedicated mobile UI の Run Detail は `lastFailureReason` を `Blocker` として表示し、`blocked` run には acknowledge 操作を出す。

受け入れ条件:

- 無限 resume しない
- blocked になった task は人間確認なしに再開されない

### 6.4 自動継続禁止カテゴリを実装する

- [x] 課金
- [x] 認証
- [x] secret exposure
- [x] destructive / irreversible operation
- [x] Work external communication

メモ:

- `evaluateAutoContinuationPolicy` を追加。resume/continuation 候補の text と boundary から禁止カテゴリを判定する。
- 課金・secret exposure・破壊的/不可逆操作は `blocked`、認証と Work external communication send は `needs_review` に落とす。

受け入れ条件:

- 上記カテゴリは resume ではなく blocked / needs_review になる

## P2: Mobile Web UI

### 7.1 API を mobile autonomous 用に補強する

- [x] task 投入 API
- [x] run 一覧 API
- [x] run detail API
- [x] stop API
- [x] resume API
- [x] executor 変更 API
- [x] blocker 確認 API
- [x] Obsidian / GitHub / PR / workspace link API

メモ:

- task 投入 API は既存 `/api/v1/ambient/tasks/ingest` で実装済み。
- `/api/v1/ambient/runs?boundary=...` と `/api/v1/ambient/runs?taskId=...` を追加。
- `/api/v1/ambient/runs/:id?boundary=...` を追加。
- `/api/v1/ambient/runs/:id/stop` と `/api/v1/ambient/runs/:id/resume` を追加。ExecutorRegistry 経由で executor 操作し、RunStore state を更新する。
- `/api/v1/ambient/runs/:id/executor` を追加。実行中の executor 移送は拒否し、queued/停止後の次回実行向け変更だけ許可する。
- `/api/v1/ambient/runs/:id/blockers/ack` を追加。blocked run は人間確認後に `cancelled` にして自走再開しない。
- `/api/v1/ambient/tasks/:id/links` を追加。source / related / PR / Obsidian / executor run handle / branch link を URL-like な値だけから返す。

受け入れ条件:

- Web UI が必要な操作を API 経由で完結できる

### 7.2 スマホ向け画面を実装する

- [x] 新規投入
- [x] task / run 一覧
- [x] run detail
- [x] progress / validation / artifacts / blockers
- [x] stop / resume
- [x] executor 変更
- [x] links

メモ:

- `Mobile` view を追加。スマホ幅の bottom nav から task 投入、task/run 一覧、run detail、blocker 表示、links 表示を操作できる。
- run 操作は 7.1 の API client 経由に統一。stop / resume / executor 変更 / blocker 確認は `window.confirm` で誤タップ確認を挟む。
- `progress / validation / artifacts` は現時点の Run model/API で取得可能な state、updatedAt、failure reason、task links として MVP 表示する。専用 event timeline / artifacts API が必要なら後続 TODO として分離する。
- 検証: `biome check --write packages/ui/src/Layout.tsx packages/web-app/src/store.ts packages/web-app/src/api-client.ts packages/web-app/src/App.tsx`、`tsc -p packages/ui/tsconfig.json --noEmit`、`tsc -p packages/web-app/tsconfig.json --noEmit`、`vitest run packages/web-app/src packages/ui/src`。

受け入れ条件:

- スマホブラウザで 6 機能が完結する
- 重要操作は誤タップしにくい確認 UI を持つ

### 7.3 公開方式を決める

- [x] LAN 限定
- [x] Tailscale / VPN
- [x] 認証付き tunnel
- [x] 公開インターネット直出し禁止を明記する

メモ:

- 既定の server bind host を `127.0.0.1` にした。LAN に出す場合だけ `AIRLOCK_HOST=0.0.0.0` を明示する。
- 推奨は Tailscale / VPN、または認証付き tunnel を `127.0.0.1:3000` に終端する構成。trusted LAN bind は firewall / VPN-only network がある場合だけ許可。
- direct public internet exposure と public tunnel without authentication は禁止として `deploy/README.md` に明記。
- `deploy/.env.example` は Airlock 用の `AIRLOCK_*` 変数へ更新し、`AIRLOCK_HOST` の安全な既定を記録した。
- 検証: `tsc -p packages/server/tsconfig.json --noEmit`、`vitest run packages/server/src/__tests__/config-loader.test.ts packages/server/src/__tests__/api.test.ts`。

受け入れ条件:

- スマホからアクセスできる
- Work / Private connector credential を外部公開しない

## P2: Harness レーン

### 8.1 harness 判定を intake 全経路で統一する

- [x] GitHub label `agent:harness`
- [x] Obsidian front matter
- [x] Web UI select
- [x] manual task creation

メモ:

- `AmbientTask.kind` の hint parser / text tag parser を shared に追加。`harness` / `agent:harness` / `@harness` を canonical な `kind: "harness"` に正規化する。
- GitHub Issue は既存 `agent:harness` label mapping を維持し、Obsidian Inbox front matter は `task_kind` / `kind` / `airlock_kind` / `harness: true` を受け付ける。
- Mobile Web UI の新規投入に Coding / Harness select を追加し、`/api/v1/ambient/tasks/ingest` は `kind` を受け付ける。
- Electron/manual text capture は `@harness` tag を認識し、元タスク文面から tag を除去する。
- 検証: `tsc -p packages/shared/tsconfig.json`、`tsc -p packages/server/tsconfig.json --noEmit`、`tsc -p packages/electron-app/tsconfig.json --noEmit`、`tsc -p packages/web-app/tsconfig.json --noEmit`、`vitest run packages/shared/src/__tests__/ambient-domain.test.ts packages/server/src/__tests__/ambient-router.test.ts packages/server/src/__tests__/inbox-parser.test.ts packages/server/src/__tests__/github-issue-intake.test.ts packages/server/src/__tests__/github-issue-source.test.ts packages/server/src/__tests__/api.test.ts packages/electron-app/src/__tests__/text-intake.test.ts`。

受け入れ条件:

- どの intake でも `AmbientTask.kind = "harness"` に正規化される

### 8.2 harness policy を実装する

- [x] 自動 merge 禁止
- [x] terminal 前に `needs_review` 強制
- [x] destructive change / self-modifying change の追加確認
- [x] 進行中 Airlock run を壊す変更は次回起動から反映する

メモ:

- `evaluateHarnessPolicy` / `applyHarnessDispatchPolicy` を追加。harness task は auto-merge 不許可、terminal success 前 review 必須、dispatch 後も `approvalStatus: "needs_review"` に残す。
- destructive / irreversible / self-modifying Airlock change は `requiresAdditionalConfirmation` を立てる。
- startup / restart / systemd / executor / orchestrator など runtime-affecting change は `applyRuntimeChangesAfterRestart` を立てる。
- 現在の `TaskPacket` に auto-merge field が存在しないことを dispatch test で固定した。
- 検証: `tsc -p packages/server/tsconfig.json --noEmit`、`vitest run packages/server/src/__tests__/harness-policy.test.ts packages/server/src/__tests__/ambient-dispatch-service.test.ts`。

受け入れ条件:

- Airlock 自体の改善 PR は必ず人間レビュー待ちになる
- auto-merge 経路が存在しないことを test で固定する

### 8.3 harness 監査ログを追加する

- [x] audit-log に harness flag / reason / reviewer requirement を残す
- [x] Obsidian Run note に smoke test / rollback note を出す
- [x] UI で harness run を識別できる

メモ:

- harness dispatch 時に audit-log `details` へ `harness: true`、policy reasons、`reviewerRequirement: "needs_review_before_terminal"`、追加確認と次回起動反映の判定を残す。
- Obsidian Run note に `harness: true` front matter と `# Harness` section を追加。smoke test / rollback note / reviewer requirement / reasons を投影する。
- Mobile Run list/detail で紐づく task が harness の run を識別できる。
- 検証: `tsc -p packages/server/tsconfig.json --noEmit`、`tsc -p packages/web-app/tsconfig.json --noEmit`、`vitest run packages/server/src/__tests__/ambient-dispatch-service.test.ts packages/server/src/__tests__/harness-policy.test.ts packages/server/src/__tests__/obsidian-progress-sink.test.ts packages/web-app/src/__tests__/store.test.ts`。

受け入れ条件:

- harness run の判断履歴を後から追跡できる

## P2: exe.dev

### 9.1 exe.dev 操作面 spike

- [x] 公式ドキュメントと実機で API / CLI / SSH の利用可否を確認する
- [x] 認証方式を確認する
- [x] 並列実行上限を確認する
- [x] log tail / stop / resume の可否を確認する
- [x] API >= SSH > CLI の優先順位で採用経路を決める

メモ:

- 詳細は `tasks/tasks/mobile-autonomous/step9-exe-dev-spike.md`。
- 公式 docs 上、公開 REST API は確認できず、操作面は `ssh exe.dev ...` が正本。`ssh exe.dev new` / `ssh <vm>.exe.xyz` / `ssh exe.dev rm <vm-name>` が確認できる。
- 非対話 smoke は `ssh -o BatchMode=yes exe.dev help` で実施し、この環境では exe.dev 認証済み鍵がなく `Permission denied (publickey,keyboard-interactive)`。VM 実操作は未実施。
- log tail / stop / resume は exe.dev 固有 API ではなく通常 VM 上の SSH process model として扱う。9.2 は `SshPcExecutor` の remote pid/log/prompt/resume 方式を流用する。
- 採用経路は SSH。公開 REST API は採用せず、CLI は独立 binary ではなく SSH subcommand とみなす。

受け入れ条件:

- Step 9.2 以降の実装方式が一次情報ベースで決まっている

### 9.2 ExeDevExecutor を実装する

- [x] `Executor` interface 実装を defer する判断を記録する
- [x] Private boundary 限定にする
- [x] Work boundary は policy で拒否する
- [x] 課金 / usage / concurrency を監視する
- [x] resume が Step 6 と同じ仕組みで効くようにする

メモ:

- `ExeDevExecutor` を追加。`ssh <vm>.exe.xyz` 前提の SSH process model で `start/status/logs/resume/stop` を実装し、handle は `exe-dev://<vm>/<runId>` にする。
- `SshPcExecutor` は `kind` 注入に対応し、remote pid/log/prompt/resume/stop の実装を exe.dev と共有する。
- `ExeDevExecutor` は `boundary !== "private"` を remote command 前に拒否する。Work boundary は送信されない。
- exe.dev の machine-readable usage API は確認できないため、`maxConcurrentRuns` の config-backed active run guard と `getUsageSnapshot()` で保守的に監視する。
- VM 作成/削除は自動化しない。MVP は pre-provisioned VM を対象にして課金・ライフサイクルの事故を避ける。
- 検証: `tsc -p packages/server/tsconfig.json --noEmit`、`vitest run packages/server/src/__tests__/exe-dev-executor.test.ts packages/server/src/__tests__/ssh-pc-executor.test.ts packages/server/src/__tests__/executor-registry.test.ts`。

受け入れ条件:

- Private task を exe.dev で実行できる
- Work task は送信前に拒否される

## P2: Sprites

### 10.1 Sprites.dev 操作面確認

- [x] API / CLI / SDK の利用可否を確認する
- [x] checkpoint / restore の実装単位を確認する
- [x] 課金 / concurrency / capability metadata を確認する

メモ:

- 公式 docs で REST/WebSocket API、`sprite` CLI、JavaScript SDK (`@fly/sprites`) を確認。bundled Node は v24.14.0 で SDK 要件の Node 24+ と一致する。
- 実装は JavaScript SDK / API route を採用する。CLI はこの workspace で未インストールのため runtime 依存にしない。
- Checkpoint は `POST /v1/sprites/{name}/checkpoint`、restore は `POST /v1/sprites/{name}/checkpoints/{checkpoint_id}/restore` で、いずれも streaming NDJSON progress を返す。
- Sprites は Linux-only execution environment として扱い、macOS / iOS simulator / Xcode / AppleScript / local Keychain / desktop automation 依存 task は dispatch 前に拒否する。
- machine-readable concurrency / quota / current usage endpoint は確認できないため、MVP は `maxConcurrentRuns` の config-backed guard と usage snapshot で保守的に扱う。
- 詳細: `tasks/tasks/mobile-autonomous/step10-sprites-spike.md`

受け入れ条件:

- SpritesExecutor の実装方式が決まる

### 10.2 SpritesExecutor を実装する

- [x] `Executor` interface を実装する
- [x] Linux 完結タスクだけを受ける
- [x] macOS 実機依存タスクを拒否する
- [x] checkpoint / restore を progress と run state に反映する
- [x] 課金監視を dispatch policy に入れる

メモ:

- `SpritesExecutor` を追加。`SpritesClientPort` 経由で checkpoint / restore / session start / status / logs / resume / stop を扱い、handle は `sprites://<spriteName>/<sessionId>` にする。
- MVP は Private-only。Work boundary は client call 前に拒否する。
- prompt guard で macOS / iOS simulator / Xcode / AppleScript / local Keychain などの実機依存 task を dispatch 前に拒否する。
- checkpoint / restore の streaming event は `progressAppended` に反映する。Run state は start/status/stop で `preparing` / `running` / `done` / `failed` / `cancelled` に進める。
- Sprites の machine-readable usage / concurrency endpoint は確認できないため、`maxConcurrentRuns` の config-backed guard と `getUsageSnapshot()` を課金監視の MVP とする。
- 検証: `tsc -p packages/server/tsconfig.json --noEmit`、`vitest run packages/server/src/__tests__/sprites-executor.test.ts`。

受け入れ条件:

- Linux 完結 task が Sprites で実行できる
- capability mismatch が router で弾かれる

## P3: Optional / Deferred

### 11.1 LocalTmuxExecutor

- [x] MVP に含める必要があるか再評価する
- [x] tmux pane 解析に依存しすぎない adapter 設計を書く
- [x] `Executor` interface を実装する

受け入れ条件:

- 既存 scripts 移行需要がある場合だけ実装する

メモ:

- `plan.md` の既存方針どおり、既存 scripts 移行需要が出るまで MVP から defer する。
- `Executor` 実装は現時点では不要。再開時の adapter 設計だけ `tasks/tasks/mobile-autonomous/optional-deferred-decisions.md` に記録。

### 11.2 GitHub ProgressSink

- [x] Obsidian projection だけで足りるか判断する
- [x] Issue comment / check run / PR comment の候補を比較する
- [x] Work communication 自動送信禁止と矛盾しない方式を選ぶ

受け入れ条件:

- GitHub 側の進捗反映方式が明文化される

メモ:

- MVP は Obsidian projection と Mobile UI で足りるため GitHub writeback は defer する。
- Issue comment / PR comment は Work communication 自動送信禁止と衝突しやすい。check run も remote write side effect のため credential scope 確認後に限定する。
- 詳細: `tasks/tasks/mobile-autonomous/optional-deferred-decisions.md`

### 11.3 Executor pool / secret injection boundary

- [x] Work / Private で executor pool を共有するか決める
- [x] secret injection を executor ごとに制限する
- [x] remote executor に connector token を渡さない invariant を test する

受け入れ条件:

- exe.dev / Sprites を Work に解放する前提条件が明確になる

メモ:

- MVP では remote executor pool を Work / Private で共有しない。
- exe.dev / Sprites は Private-only のまま。Work 解放条件は `tasks/tasks/mobile-autonomous/optional-deferred-decisions.md` に記録。
- `ExecutorDispatchService` で remote executor (`ssh-pc` / `exe-dev` / `sprites`) に渡す environment から connector token / credential / raw communication history を除外する。

## P3: LLM Provider Abstraction の残確認

`plan.md` では Mobile Autonomous Work 後に再開する保留項目だが、現行コードには `llm-provider` / `llm-usage` / `llm-auth` / `UsageMonitor` が一部存在する。
したがって、実装 TODO ではなくまず差分確認から入る。

- [x] `plan.md` の LLM Provider Abstraction 節を現行コードに合わせて更新する
- [x] `CodexRunner` が実 API client を使う経路と mock 経路を棚卸しする
- [x] Triage / Codex / Claude の credential 解決が統一されているか確認する
- [x] Usage Monitor の WebSocket / config 配線を棚卸しし、UI e2e 不足を切り出す
- [x] 不足があれば Mobile Autonomous Work とは別 TODO に切り出す

メモ:

- 現状棚卸し: `tasks/tasks/mobile-autonomous/llm-provider-abstraction-audit.md`
- shared provider / usage 型、server `llm-auth`、usage fetcher、UsageMonitor、WebSocket `usage-summary` 配線は実装済み。
- `CodexRunner` は DI 可能で、production 経路は `agent-runner-factory.ts` から `RealOpenAIClient` を選ぶ。API key がなければ mock fallback。
- Triage は `AIRLOCK_TRIAGE_*` 経路が残っており、shared `CredentialResolver` への完全統一は別ストリームの設計事項。
- Usage Monitor の server/WebSocket/config 配線は確認済み。専用 UI e2e は Mobile Autonomous Work から切り出す。

受け入れ条件:

- LLM provider 系が「実装済み」か「別ストリーム検証」か区別される

## P3: 動作確認・孤立コード調査

2026-05-02 に、TODO 完了後の実行可能性と孤立コードを確認した。

- [x] 型チェックを全 package で確認する
- [x] 全体テストを再実行する
- [x] Web production build を確認する
- [x] server の最小起動と API smoke を確認する
- [x] production から参照されない明確な孤立コードを削除する
- [x] public API / connector API / テスト保証 API として残す候補を分離する

メモ:

- 検証環境では通常 PATH に `pnpm` が無いため、bundled Node と `node_modules/.bin/*` で確認した。
- 型チェックは `packages/shared` / `packages/server` / `packages/ui` / `packages/web-app` / `packages/electron-app` で通過。
- 全体テストは `150 files / 1847 tests` が通過。
- `packages/web-app` の production build は通過。
- `packages/server/dist/main.js` を `--agent-runner mock` で起動し、`GET /api/v1/tasks` が `200 {"tasks":[]}` を返すことを確認。
- 初回確認では `ambient-memory-service` / `ambient-store` の短期メモリ系テストが落ちた。原因は短期メモリ TTL が古い task audit 時刻基準になり、保存直後に期限切れ扱いになり得ること。`saveTaskWithInitialMemory()` は保存時刻基準で短期メモリを作るよう修正済み。
- 明確な孤立コードとして、production / test どちらからも参照されない `packages/electron-app/src/local-connector-configuration-store.ts` を削除済み。connector configuration の実体は `local-control-plane-store.ts` に統合済み。
- `filterToolsByPacket`、GitHub issue connector 系、schema 由来の exported type は孤立候補として検出されたが、public-ish API / connector API / テストで保証する convenience API が混ざるため削除対象から除外した。
- Electron の実 GUI 起動は今回の検証範囲外。Electron 側の型チェックと unit test は通過。

関連コミット:

- `b91a092 fix: 短期メモリのTTL基準時刻を修正`
- `aa65cad chore: 孤立したElectron設定ストアを削除`

受け入れ条件:

- 最小起動できる状態が証跡つきで残る
- 孤立コードの削除対象と保留対象が混同されない

## Cross-Cutting Safety Checklist

- [x] Work / Private / Ambiguous の storage / memory / credential / log namespace を分離する
- [x] ambiguous task を executor に dispatch しない
- [x] task original text を上書きしない
- [x] AI enrichment は original text と別管理する
- [x] Issue / Obsidian / Web UI 由来文字列を shell / path / branch に直接使わない
- [x] Work external communication は read / draft 中心、send は自動化しない
- [x] remote executor に connector token / raw communication history を渡さない
- [x] destructive operation は needs_review / blocked に落とす
- [x] harness task は auto-merge しない
- [x] progress projection failure が run state の正本を壊さない

メモ:

- 証跡: `tasks/tasks/mobile-autonomous/cross-cutting-safety-audit.md`

## Suggested Next File Split

- `tasks/tasks/mobile-autonomous/step3-ssh-pc-executor.md`
- `tasks/tasks/mobile-autonomous/step4-github-issue-intake.md`
- `tasks/tasks/mobile-autonomous/step5-stall-resume.md`
- `tasks/tasks/mobile-autonomous/step6-mobile-web-ui.md`
- `tasks/tasks/mobile-autonomous/step8-harness-lane.md`
