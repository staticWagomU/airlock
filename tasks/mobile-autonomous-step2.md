# Mobile Autonomous Work — Step 2 Tasks

Step 2 = `ObsidianProgressSink` 実装 (packages/server または専用 module)。

正本: [plan.md](../plan.md) Step 2 セクション。
依存: Step 1 完了 (`ProgressSink` interface, `Run`, `RunState`, `Executor` 型がすべて存在)。
設計: [design-mobile-autonomous-work.md](../design-mobile-autonomous-work.md) §7 (Obsidian 連携)。

進め方: TDD (Red → Green → Refactor) を 1 サブタスクごとに回す。各サブタスクは原則 1 commit。codex review 指摘は別 commit で対応してよい (Step 1 同様)。

---

## 完了メモ (2026-05-01)

Step 2 の MVP 実装は完了。

実装:

- `packages/server/src/obsidian/obsidian-progress-sink.ts`
  - `ObsidianProgressSink implements ProgressSink`
  - `vaultPath` 配下の `Agent/Runs/run_<safe-run-id>.md` に Run note を生成・更新
  - `resolveRunContext` で `repo` / `executor` / `source` / `issue` / `taskText` を projection 用に注入可能
  - front matter の `run_id` は元値を保持し、実ファイル名だけ path-safe に sanitize
  - absolute `runsDir` を拒否し、relative traversal は vault 外 escape として拒否
  - 同一 run の write を queue 化
  - `debounceMs` 指定時も append event を落とさず順序保持で flush
  - atomic write (`tmp` file + `rename`) で中途半端な note を残しにくくする
- `packages/server/src/index.ts`
  - `ObsidianProgressSink` と関連型を export
- `packages/server/src/__tests__/obsidian-progress-sink.test.ts`
  - Run note 生成、front matter 更新、section 更新、append、path safety、debounce、status 巻き戻り防止を test

対応済みサブタスク:

- 2.1 Run note の生成 (`runStarted`)
- 2.2 Front matter の差分書き換え
- 2.3 `# Plan` の書き換え (`planUpdated`)
- 2.4 `# Progress` への append (`progressAppended`)
- 2.5 `# Validation` の書き換え (`validationUpdated`)
- 2.6 `# Artifacts` への append (`artifactAdded`)
- 2.7 `# Blockers` の書き換え (`blockerSet`)
- 2.8 `runFinished` の反映
- 2.9 Vault 書き込み競合回避の MVP 対応 (same-run queue + debounce batch + atomic write)

当時の後続送り:

- 2.10 端末起動時の replay
  - event 履歴の正本 store がまだ未確定。
  - `audit-log` は task-level governance で、run-level progress event の履歴としては責務が違う。
  - Step 5 (stall detection / recovery) で run event store または projection rebuild の設計と一緒に扱う。
- 実 Obsidian vault への手動 smoke test
  - unit test は `mkdtemp` に隔離済み。
  - 実 vault path はユーザー環境依存なので、接続設定が入った段階で確認する。

検証:

- `PATH=/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH node_modules/.bin/vitest run packages/server/src/__tests__/obsidian-progress-sink.test.ts`
  - pass: 14 tests
- `PATH=/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH node_modules/.bin/tsc -p packages/server/tsconfig.json`
  - pass
- `PATH=/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH node_modules/.bin/biome check --write packages/server/src/obsidian/obsidian-progress-sink.ts packages/server/src/__tests__/obsidian-progress-sink.test.ts`
  - pass
- `PATH=/Users/wagomu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH node_modules/.bin/vitest run --project server`
  - fail: 902 tests 中 846 passed / 56 failed
  - 主因は既存の `better-sqlite3` native binding 不在と既存 `ambient-memory-service` 系の失敗。
  - 新規 `obsidian-progress-sink.test.ts` はこの全体実行内でも pass。

関連 commits:

- `789a7f0 feat(server): Obsidian進捗Sinkを追加`
- `dd1e130 fix(server): Obsidian進捗Sinkのパス安全性を強化`
- `f059c12 fix(server): Obsidian進捗状態の巻き戻りを防ぐ`

Definition of Done 判定:

1. 新規 test は green。全体 test は既存要因で fail。
2. `ObsidianProgressSink implements ProgressSink` は型レベルで成立。
3. 7 種類の event variant の書き込み挙動は unit test で検証済み。
4. `# Task` を破壊しない invariant は test 済み。
5. test vault は `mkdtemp` で隔離済み。
6. Step 2 関連実装は Conventional Commits 形式で commit 済み。

---

## 前提と決定事項 (Step 1 完了時点)

- `ProgressSink.emit(event: ProgressEvent): Promise<void>` が `packages/shared/src/progress-sink.ts` に定義済み
- 7 種類の event variant: runStarted / planUpdated / progressAppended / validationUpdated / artifactAdded / blockerSet / runFinished
- 各 variant は base meta (runId / taskId / emittedAt) を必須
- `finalRunStateSchema` は `done | cancelled | blocked` に narrow 済み
- `ObsidianProgressSink` の置き場は server か別 package か、Step 2 着手時に検討 (vault は人間の手元、server は別ホストに置く可能性。最初は `packages/server/src/obsidian/` で開始する想定)

---

## 設計の核 (design §7)

### Note 構造

```
Agent/
  Inbox/
  Runs/
    run_20260501_123400_meet-jerky.md
  Projects/
  Daily/
```

### Run note の sections

```md
---
run_id: run_xxx
task_id: task_xxx
repo: ...
status: running
executor: ssh-pc:mac-mini
source: github_issue
issue: 123
branch: agent/issue-123
started_at: ISO
updated_at: ISO
---

# Task         (元タスク本文。破壊しない)
# Plan         (planUpdated で書き換え)
# Progress     (progressAppended で append)
# Validation   (validationUpdated で書き換え)
# Artifacts    (artifactAdded で append)
# Blockers     (blockerSet で書き換え。空配列なら "なし")
```

### 更新ルール (design §7.3)

- run 開始時に Run note を作る (runStarted を受けた瞬間)
- meaningful milestone ごとに `# Progress` を追記する
- checklist は完了時に更新する
- ブロッカーは `# Blockers` に明示する
- Obsidian note から task の元本文を消さない

---

## 想定サブタスク (TDD で回す前提の素案、着手時に refine)

### 2.1 Run note の生成 (runStarted)

- front matter (run_id / task_id / repo / status / executor / branch / started_at / updated_at) を含む新規ファイルを vault 内 `Agent/Runs/run_<runId>.md` に作る
- 既存ファイルがあれば idempotent に front matter のみ更新 (再起動 / replay 対応)
- ファイル本体は section header の skeleton (`# Task` / `# Plan` / `# Progress` / `# Validation` / `# Artifacts` / `# Blockers`) を含む

### 2.2 Front matter の差分書き換え

- `applyRunTransition` 結果を Run note に反映する経路を作る (state / updated_at の最低限)
- 元 task 本文 (`# Task`) は破壊しない invariant をテストで強制

### 2.3 `# Plan` の書き換え (planUpdated)

- checklist 形式の markdown を生成（checked / unchecked task-list markers）
- 既存 `# Plan` section を完全置換 (idempotent)

### 2.4 `# Progress` への append (progressAppended)

- timestamp ヘッダ (`## HH:MM`) + text を section 末尾に append
- 既存 entry を編集しない

### 2.5 `# Validation` の書き換え (validationUpdated)

- pending / passed / failed の checklist 表現
- 既存 `# Validation` section を完全置換

### 2.6 `# Artifacts` への append (artifactAdded)

- kind / ref / label を bullet として append
- pr / log / workspace / other の formatting

### 2.7 `# Blockers` の書き換え (blockerSet)

- 空配列なら "なし" を書く
- 配列ありなら箇条書き

### 2.8 runFinished の反映

- front matter status を finalState で更新
- reason があれば `# Blockers` 末尾に追記
- updated_at を更新

### 2.9 Vault 書き込み競合回避 (debounce / batch)

- design §7.3 で言及された「人間の手編集と Airlock の追記が衝突する可能性」への対応
- 同 run note への複数 emit が短時間に来る場合の合流戦略 (e.g. 100ms debounce)

### 2.10 端末起動時の replay

- 進行中 run の event 履歴 (audit-log / 内部 store?) を Run note と sync する経路
- これは Step 5 (stall detection) と関連。スコープ判断は Step 2 着手時

---

## Step 2 の Definition of Done (素案、着手時に refine)

1. `pnpm -w test` で新規追加 test がすべて green、既存 test に新規 regression 0
2. `ObsidianProgressSink implements ProgressSink` が型レベルで成立
3. 7 種類の event variant に対応する書き込み挙動が unit test で検証されている
4. 元 task 本文 (`# Task`) を破壊しない invariant が test で強制されている
5. vault path はテスト時に `mkdtempSync` 経由で隔離されている (CI で安全)
6. 各サブタスクが Conventional Commits 形式で commit されている

---

## 注意 (Step 1 で学んだこと)

- baseline で server / ui に pre-existing test failure / TS error が多数ある。新規 regression を生まないことが実質的合格基準
- biome の `assist/source/organizeImports` は新規ファイル追加時に頻出 → 早めに `pnpm exec biome check --write` で整える
- zod `.default()` は output 型では required になる (input optional / output required)。Step 1 で normalizeAmbientTask helper を作った経験を Step 2 でも応用する場面が出るかも
- codex review は `--commit HEAD` で diff 単位でかける。`--uncommitted` は plan.md / research.md / tasks/ も含めると重く、頻繁に hang する
- spec §16 抽象化方針 (refactor-policy-table.md) との整合は各サブタスクの Refactor フェーズで都度確認する
