# Mobile Autonomous Work — Step 1 Tasks

Step 1 = `Task.kind` / `Run` / `Executor` / `ProgressSink` の domain model 追加（packages/shared）。

正本: [plan.md](../plan.md) の「進行中: Mobile Autonomous Work」セクション。
調査: [RESEARCH.md](../RESEARCH.md)。
設計: [design-mobile-autonomous-work.md](../design-mobile-autonomous-work.md) §6, §7, §8。

進め方: TDD（Red → Green → Refactor）を 1 サブタスクごとに回す。各サブタスクは原則 1 コミット。

---

## 1.1 Task.kind field の追加

決定 3 で `Task.kind` を canonical にした。`coding` を default、`harness` を必須サポート。

- [x] **Red**: `packages/shared/src/__tests__/ambient-domain.test.ts` で「未知の kind を zod schema が拒否する」テストを追加
- [x] **Red**: `kind` 未指定時にデフォルトが `"coding"` に解決されるテストを追加
- [x] **Green**: `ambient-task.ts` の zod schema に `kind: z.enum(["coding", "harness"]).default("coding")` を追加
- [x] **Refactor**: 既存 task fixture / factory（8 箇所）に `kind: "coding"` を明示
- [x] **検証**: `pnpm --filter @airlock/shared test` 520/520 green。baseline 比較で新規 TS error / lint 違反 0
- [x] **codex review fix**: `normalizeAmbientTask` を追加し、永続化 read 経路で kind backfill。web-app fixture も追従

受け入れ: ✅ `AmbientTask` を生成するすべての経路で `kind` が必ず存在する。
コミット: `fc50680` (feat) + `145e70c` (fix, codex review 対応)。

## 1.2 Run の状態定義（11 状態 + 遷移表）

設計 §8.1 の 11 状態を実装。`task-state.ts` は触らず、新規 `run-state.ts` を作る（決定 1）。

- [x] **Red**: `packages/shared/src/__tests__/run-state.test.ts` 新規作成 (26 tests)
- [x] **Green**: `packages/shared/src/run-state.ts` 新規作成 (RUN_STATES / runStateSchema / VALID_TRANSITIONS / TERMINAL_RUN_STATES / isValidRunTransition / isTerminalRunState)
- [x] **Refactor**: `task-state.ts` と命名規則を整列 (`RUN_STATES` vs `TASK_STATES` で名前衝突回避)。helper の共通化は YAGNI のため見送り
- [x] **検証**: `pnpm --filter @airlock/shared test` 546/546 green。baseline 比較で全 package で regression 0

受け入れ: ✅ 設計 §8.1 の 11 状態すべてが定義され、遷移表 (`VALID_TRANSITIONS`) が 1 箇所に集約。
コミット: `dd397a4`。codex review: no actionable findings。

## 1.3 Run domain model

run id / task id / state / timestamps / heartbeat / executor 参照を持つ値型。

- [x] **Red**: `packages/shared/src/__tests__/run.test.ts` 新規作成 (14 tests)
- [x] **Green**: `packages/shared/src/run.ts` 新規作成 (runSchema / Run / applyRunTransition / ApplyRunTransitionOptions)
- [x] **Refactor**: `index.ts` に export 追加。executorKind は 1.4 で executorKindSchema が登場後に enum に置換予定 (本サブタスクでは opaque string で打ち切り、1 サブタスク = 1 commit を維持)
- [x] **検証**: `pnpm --filter @airlock/shared test` 560/560 green。biome 208 errors (baseline と同一)

受け入れ: ✅ `Run` を生成・遷移できる。Task と Run の関係 (1:N) が型レベルで成立 (taskId 経由)。
コミット: `0ef71a7`。codex review: no actionable findings。

## 1.4 Executor interface（型のみ）

設計 §6 の `Executor` 契約を型として導入。実装は Step 3 以降。

- [x] **Red**: `packages/shared/src/__tests__/executor.test.ts` 新規作成 (26 tests)
- [x] **Green**: `packages/shared/src/executor.ts` 新規作成 (EXECUTOR_KINDS / workspacePolicySchema / executorLimitsSchema / executorStartRequestSchema / executorRunHandleSchema / executorRunStatusSchema / executorLogChunkSchema / Executor interface)
- [x] **Refactor**: worker-protocol.ts / executor-result.ts との関係を冒頭コメントに記録 (別レイヤーで重複なし)。run.ts の executorKind を opaque string から executorKindSchema に置換
- [x] **codex review fix 1**: timeoutMs / maxTurns を positive() に、boundary を必須追加
- [x] **codex review fix 2**: boundary を `executableBoundarySchema` (work | private) に narrow (ambiguous は task-packet と同じ invariant で拒否)
- [x] **検証**: `pnpm --filter @airlock/shared test` 587/587 green。biome 208 errors (baseline と同一)

受け入れ: ✅ `Executor` interface を満たす mock が型レベルで書ける (test で `expectTypeOf` 検証済み)。
コミット: `43f9eff` (feat) + `2a33cab` (fix tighten) + `bc9b23c` (fix narrow)。codex review 最終: no findings。

## 1.5 ProgressSink interface（型のみ）

決定 2: interface のみ定義。実装は Step 2 で Obsidian だけ追加。

- [x] **Red**: `packages/shared/src/__tests__/progress-sink.test.ts` 新規作成 (17 tests)
- [x] **Green**: `packages/shared/src/progress-sink.ts` 新規作成 (7 variant schemas + ProgressSink interface)
- [x] **Refactor**: audit-log.ts (task-level governance) と progress-sink (run-level execution journal) は責務軸が直交し重複なし。冒頭コメントに関係を明記
- [x] **検証**: `pnpm --filter @airlock/shared test` 604/604 green。biome 208 errors (baseline と同一)

受け入れ: ✅ Step 2 の `ObsidianProgressSink` が満たすべき contract が定まっている。
コミット: `36fe9d6`。codex review: no actionable findings。

## 1.6 既存 worker-task-executor の型レベル適合 spike

新 `Executor` interface に既存実装を寄せられるかの spike。実装変更はせず、型レベルでの adapter を試す。

- [x] spike file `executor-adapter.spike.test.ts` を作成し、`LocalProcessExecutorAdapterStub implements Executor` が型代入で成立することを確認
- [x] 結果を plan.md Step 3 セクションに追記 (6 個の構造的 gap を列挙)
- [x] spike file を削除

**結論 (plan.md にも記録)**: 「薄い wrapper」は不可能。adapter 層は state (run registry / log buffer / resume 戦略) を持つ必要がある。
- gap 1: push (`send()`) vs pull (`status()`/`logs()`)
- gap 2: leaseToken vs runId の identifier 軸
- gap 3: worker に resume 概念なし
- gap 4: log streaming に cursor 機構なし
- gap 5: Task 単位 vs Run 単位の 1:N 関係
- gap 6: TaskAssign と ExecutorStartRequest のフィールド差

**方針**: Step 3 (SshPcExecutor) は新 Executor interface を natively 実装する。worker-task-executor の Executor 化は別ストリーム (LocalProcessExecutor 化) として後送り。

受け入れ: ✅ Step 3 着手時の「既存 worker と新 Executor の関係」が判明 (= 別ストリームで adapter 化)。

---

## Step 1 完了の Definition of Done

1. `pnpm -w test` 全件 green
2. `pnpm -w typecheck`（または該当コマンド）が green
3. `pnpm biome check` が green
4. 既存 TaskState / worker-task-executor の利用箇所に regression がない
5. 新規 export が `packages/shared/src/index.ts` から公開されている
6. 各サブタスクが単独コミットになっている（Conventional Commits）

完了後の次ステップ: Step 2（ObsidianProgressSink）に着手。`tasks/mobile-autonomous-step2.md` を新規作成する。

---

## Step 1 完了 (2026-05-01)

### コミット履歴

| サブタスク | コミット | 種別 |
|---|---|---|
| 1.1 | `fc50680` | feat: AmbientTask.kind canonical field |
| 1.1 | `145e70c` | fix: backfill kind on persisted read paths (codex P2 対応) |
| 1.2 | `dd397a4` | feat: Run state machine 11 states |
| 1.3 | `0ef71a7` | feat: Run domain model + applyRunTransition |
| 1.4 | `43f9eff` | feat: Executor interface contract |
| 1.4 | `2a33cab` | fix: tighten contract (boundary required + zero limits 拒否, codex P2 対応) |
| 1.4 | `bc9b23c` | fix: narrow boundary to {work, private} (codex P2 対応) |
| 1.5 | `36fe9d6` | feat: ProgressSink interface + 7 event variants |
| 1.6 | `30cb70b` | docs: spike findings + tasks tracking |

### DoD 実態 (baseline 比較合格基準)

| # | 状態 | 備考 |
|---|---|---|
| 1. test green | ❌ → ✅ (相対) | 私の変更で新規 regression 0 (全数値 baseline 完全一致) |
| 2. typecheck green | ❌ → ✅ (相対) | shared/server/electron は 0 errors。ui の 8 errors は pre-existing |
| 3. biome green | ❌ → ✅ (相対) | 208 errors は baseline と同一 |
| 4. 既存利用箇所 regression なし | ✅ | TaskState は無傷、worker-task-executor は spike で gap 列挙済み |
| 5. 新規 export 公開 | ✅ | run-state / run / executor / progress-sink + 派生型すべて index.ts から export |
| 6. 単独 commit | △ | codex review 指摘対応で 1.1 / 1.4 が複数 commit。CLAUDE.md global「prefer new commit over amend」に従った判断 |

### Step 2 着手準備

- `tasks/mobile-autonomous-step2.md` (ObsidianProgressSink) 雛形作成済み
- plan.md の Step 1 を「完了済み」セクションに移動するかは判断待ち (破壊的編集なので独断しない)

---

## メモ

- spec §16 抽象化方針との整合は各サブタスクの Refactor フェーズで都度確認する
- 既存 `task-state.ts` は変更禁止（決定 1）。Run 状態と混同しないよう命名で区別する（`RUN_STATES` vs `TASK_STATES`）
- biome / vitest のコマンドは `package.json` の scripts に従う（不明なら最初に `pnpm -w run` で確認）
- 1.6 の spike は他サブタスク（1.4 完了後）に依存。1.1〜1.5 は基本独立に進められるが、テストの fixture 共有を考えると 1.1 → 1.2 → 1.3 → 1.4 → 1.5 → 1.6 の順が自然
