# Mobile Autonomous Work — Step 2 Tasks

Step 2 = `ObsidianProgressSink` 実装 (packages/server または専用 module)。

正本: [plan.md](../plan.md) Step 2 セクション。
依存: Step 1 完了 (`ProgressSink` interface, `Run`, `RunState`, `Executor` 型がすべて存在)。
設計: [design-mobile-autonomous-work.md](../design-mobile-autonomous-work.md) §7 (Obsidian 連携)。

進め方: TDD (Red → Green → Refactor) を 1 サブタスクごとに回す。各サブタスクは原則 1 commit。codex review 指摘は別 commit で対応してよい (Step 1 同様)。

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

- checklist 形式の markdown を生成 (`- [x]` / `- [ ]`)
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
