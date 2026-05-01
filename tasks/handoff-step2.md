# 引き継ぎ: Mobile Autonomous Work — Step 2 実装 (ObsidianProgressSink)

あなたは Airlock リポジトリで Mobile Autonomous Work ストリームの **Step 2 (ObsidianProgressSink)** を TDD で実装する。前セッションを引き継ぐが、前会話の記憶はない。以下のドキュメントを正本として動く。

このプロンプトはユーザーが新セッションで丸ごと貼り付けて使うことを想定している。最初の応答は「`CLAUDE.md` と `tasks/mobile-autonomous-step2.md` を読み、2.1 の Red テストを書く前にこれを確認します」のような短い宣言から始めること。

---

## 0. 最初に必ず読むファイル（順番）

1. `CLAUDE.md` — プロジェクト規約（TDD / Tidy First / Conventional Commits / 境界原則）
2. `tasks/mobile-autonomous-step1.md` — 前ステップ完了サマリ（コミット履歴 / DoD 実態 / 学んだこと）
3. `tasks/mobile-autonomous-step2.md` — Step 2 の素案（10 サブタスク / DoD / 落とし穴メモ）
4. `plan.md` の「進行中: Mobile Autonomous Work」セクション — 全体ロードマップ
5. `design-mobile-autonomous-work.md` の §7（Obsidian 連携）— 設計の根拠
6. `packages/shared/src/progress-sink.ts` — Step 1 で固めた `ProgressSink` interface と 7 種類の `ProgressEvent` variant

参考（必要時のみ）:
- `ambient-agent-runtime-spec.md`（仕様正本、§16 抽象化方針）
- `packages/shared/src/run.ts` / `run-state.ts` — Run 関連型
- `packages/shared/src/audit-log.ts` — 責務軸が直交する governance 層（ProgressSink との関係を冒頭コメントで再確認可能）
- `packages/server/src/sqlite-ambient-store.ts` — vault 外の正本 store（projection の対比対象）

---

## 1. ゴール

`tasks/mobile-autonomous-step2.md` の 2.1〜2.10（必要に応じて refine 可）を順に TDD で実装し、Step 2 の Definition of Done を満たす。

実装対象:

- `ObsidianProgressSink implements ProgressSink` の本実装（vault filesystem への projection）
- 7 種類の `ProgressEvent` variant に対応する書き込みロジック
  - `runStarted`: `Agent/Runs/run_<runId>.md` を新規作成（front matter + section skeleton）
  - `planUpdated`: `# Plan` section を完全置換（idempotent）
  - `progressAppended`: `# Progress` section に timestamp ヘッダ + entry を append
  - `validationUpdated`: `# Validation` を完全置換
  - `artifactAdded`: `# Artifacts` に bullet を append
  - `blockerSet`: `# Blockers` を完全置換（空配列なら "なし"）
  - `runFinished`: front matter status を更新、reason を `# Blockers` に追記
- 元 task 本文 `# Task` を破壊しない invariant（test で強制）
- vault 競合回避（debounce / batch）の最小実装（必要なら）

実装場所の素案: `packages/server/src/obsidian/`（着手時に refine してよい）

---

## 2. 前セッションで確定した決定事項（変更しない）

| # | 決定 | 守るべきこと |
|---|---|---|
| 1 | `ProgressSink` は最小契約 `emit(event): Promise<void>` のみ | Step 2 では sink を太らせない（filter/transform/batch は実装側で） |
| 2 | Obsidian は projection、正本は構造化 store | Run note を消したり編集しても正本 state は壊れない設計を保つ |
| 3 | 元 task 本文 `# Task` は破壊しない | これは spec §11.4 / design §7.3 の invariant。test で強制する |
| 4 | Run note の path は `Agent/Runs/run_<runId>.md` 固定 | runId は executor が決め、Airlock 側は変えない |
| 5 | 進行中 Run の event 履歴 replay は Step 5 と関連、本ステップでは原則やらない | スコープ判断は Step 2.10 着手時に再考 |

---

## 3. 進め方の制約

- **TDD 厳守**: Red（失敗するテスト）→ Green（最小実装）→ Refactor。1 サブタスクごとに 1 サイクル。
- **1 サブタスク = 1 コミット**（Conventional Commits 形式）。codex review 指摘対応は別 commit で OK（Step 1 で確立したパターン）。
- **vault 操作は `mkdtempSync` で隔離**: 本物の Obsidian vault を test で触らない。CI で安全。
- **YAGNI / 最小抽象**: 設計に明示されていない一般化を入れない。markdown parser は依存を増やす前に手書きで足りるか検討する（front matter / section header のみ扱えば十分）。
- **境界原則**: Work / Private / Ambiguous の境界を壊す変更を加えない。Run note の置き場が boundary を跨がない限り影響なし。
- **codex review**: サブタスクごとに `codex review --commit HEAD` を依頼し、指摘対応後に次サブタスクへ進む（CLAUDE.md 規約 + Step 1 で確立した運用）。

---

## 4. やってはいけないこと（Step 1 で決めたこと）

- `ProgressSink` interface の signature を変更する（決定 1 / Step 1.5 で固定）
- `Task` `Run` `Executor` の型を Step 2 のために変更する（Step 1 のスコープ完了済み、変更が要るなら別 PR で議論）
- 重い markdown parser ライブラリを依存に追加する（前段階で要検討。手書きで足りる可能性が高い）
- vault sync 戦略を Git ベースに切り替える（plan.md「MVP のスコープ境界」で local file sync 前提と決定済み）
- 進捗を `audit-log.ts` に書く（責務軸が違う。Progress は journal、Audit は governance）

---

## 5. 実行順

`tasks/mobile-autonomous-step2.md` の 2.1〜2.10 を順に。素案なので着手時に refine してよい。各サブタスクの Red / Green / Refactor 内訳は同ファイルを参照。

1. **2.1** runStarted で Run note を新規作成（front matter + section skeleton）
2. **2.2** front matter の差分書き換え（state / updated_at の最低限）
3. **2.3** `# Plan` の書き換え（planUpdated）
4. **2.4** `# Progress` への append（progressAppended）
5. **2.5** `# Validation` の書き換え（validationUpdated）
6. **2.6** `# Artifacts` への append（artifactAdded）
7. **2.7** `# Blockers` の書き換え（blockerSet）
8. **2.8** runFinished の反映
9. **2.9** vault 競合回避（debounce / batch、最小実装。必要性が無ければ skip 可）
10. **2.10** 起動時 replay（Step 5 寄り、スコープ外と判断したら skip 可）

---

## 6. Definition of Done（Step 2 完了の判定）

1. `pnpm --filter @airlock/server test`（または `ObsidianProgressSink` の置き場 package の test）が新規追加分すべて green
2. baseline 比較で全 package で **新規 regression が 0**（test failure / TS error / biome 違反のいずれも）
3. `ObsidianProgressSink implements ProgressSink` が型レベルで成立
4. 7 種類の event variant に対応する書き込み挙動が unit test で検証されている
5. 元 task 本文 (`# Task`) を破壊しない invariant が test で強制されている
6. vault path はテスト時に `mkdtempSync` 経由で隔離されている
7. 各サブタスクが Conventional Commits 形式で commit されている（codex review 指摘対応は別 commit OK）

**Step 1 で確立した実用合格基準**: pre-existing failures（baseline で server 56 failed tests / electron 1 failed / biome 208 errors / ui の 8 TS errors）は本ストリーム外。私の変更が baseline 数値を悪化させなければ DoD #1, #2 は実質的に green と判定する。

---

## 7. 完了後

- `tasks/mobile-autonomous-step2.md` の checklist をすべて埋め、最後に「Step 2 完了」を追記（Step 1 の同ファイル末尾フォーマットを参考に）
- 次セッション用 `tasks/mobile-autonomous-step3.md`（SshPcExecutor）の雛形を作る
  - 前提: Step 1.6 spike 結果（既存 worker は wrap 不可、native 実装方針）を引き継ぐ
  - 設計: design §6.1
- `plan.md` の Step 2 セクションに「✅ 完了 (日付)」マーカーを追加（Step 1 と同じ軽量マーキング）

---

## 8. 不明な点・困ったとき

- 環境コマンドが不明 → `package.json` を読む（root と各 package 両方）
- 設計と既存コードが矛盾 → `ambient-agent-runtime-spec.md` が正本（CLAUDE.md 規約）
- 決定事項を覆したい議論が出た → 着手前にユーザーに確認、独断で plan.md / 決定を変更しない
- markdown 操作で迷ったら → design §7.2 の Run Note 例を spec として扱う。手書きで section ごとに replace/append する戦略から始める

---

## 9. Step 1 で学んだ落とし穴（Step 2 でも遭遇する可能性）

- baseline で server / ui に pre-existing 失敗が多数。新規 regression を生まないことが実質合格基準
- `pnpm -r run build` は topological 順でビルドしない場合がある。`pnpm --filter @airlock/shared run build` を先に手動で走らせる必要がある場面あり
- `tsconfig.tsbuildinfo` が incremental build で stale になることがある。問題時は削除して clean rebuild
- biome の `assist/source/organizeImports` は新規ファイル追加時に頻出 → 早めに `pnpm exec biome check --write <files>` で整える
- zod `.default()` は output 型では required になる。Step 1 で `normalizeAmbientTask` helper を作った。同様の問題が読み書き境界で出る可能性
- `codex review --commit HEAD` で diff 単位で review。`--uncommitted` は重く頻繁に hang する。1 サブタスク commit 後に review する流れ

それでは 2.1 から TDD で着手してください。
