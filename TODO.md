# TODO

`ambient-agent-runtime-spec.md` を正本とした残課題メモ。

重要:

- このファイルは「全部やるべき一覧」ではない
- 仕様と矛盾する TODO は実装対象ではなく、削除または書き換え対象とする
- 優先順位は `ambient-agent-runtime-spec.md` と `refactor-policy-table.md` に従う

## Current State

- `AmbientTask` / memory / `TaskPacket` schema はある
- `AmbientRouter` / `AmbientIntakeEvent` はある
- `WorkCrew` / `PrivateCrew` / `AmbiguousDesk` の最小責務分離はある
- ambient task / memory / connector config は server-side SQLite に保存される
- ambient store / connector config store は boundary ごとに物理分離されている
- Web は Electron bridge がなくても server の control-plane snapshot を読める
- `TaskPacket` は redaction / policy validation / runtime validation を一部行う
- remote dispatch は worker capability と task の `agent/network/git/filesystem/tools` を照合する
- read-only connector は mock source / file source から ambient ingest できる

## Remaining Work

`ambient-agent-runtime-spec.md` の要求に基づいて分類。

### A. spec が明確に要求している（実装必須）

spec の中核価値（§2.1）と設計原則（§3）に直結するもの。

- 境界（Work/Private/Ambiguous）の視覚的表示 — §6.4 分離要件
- Ambiguous タスクのレビューワークフロー — §4.2 Ambiguous Desk の責務
- Enrichment / Evidence の表示 — §10.1 タスクデータモデル、§2.1 中核価値
- Long-term メモリ昇格の承認 UI — §11.4 昇格条件「ユーザー確認」

### B. spec に沿うが必須ではない（運用判断）

spec の意図には合致するが、明示的な要求ではないもの。

- Reconciliation Engine の Worker リカバリ — 耐障害性。spec §12 は実行能力を求めるが障害回復は規定なし
- 境界別タスクフィルター — 便利だが spec は分離を求めるのみ
- 実行監査ログ — §6.4 に監査ログの分離要件はあるが UI 閲覧は不要
- Connector 認証フロー UI — 環境変数でも spec は満たせる。UX 改善

### C. spec のスコープ外（やらなくてよい）

spec に記載がない、または spec が意図的に未確定としている項目。

- Worker ダッシュボード UI — spec はタスク・境界の UI を求めるが Worker インフラ監視は言及なし
- Electron Worker モード統合 — spec §5.2 は「ローカル制御面」を求めるが Electron を Worker にすることは求めていない
- Task Packet 可視化（Redaction プレビュー、Permission 表示）— spec §7.4 は物理的強制を求めるが表示は不要
- AI Enrichment の高度化（LLM 要約、動的信頼度）— ヒューリスティクスでも spec は満たせる。信頼度しきい値は §18 で意図的に未確定
- 運用・CLI（ランチャー、ヘルスチェック、バッチインポート）— spec に記述なし

## 1. Connector Real Integration

- [x] Email / Slack / Calendar / LINE WORKS の実データ取得コネクタを実装する
  完了:
  GmailConnectorSource / SlackConnectorSource / GoogleCalendarConnectorSource / LineWorksConnectorSource を実装。
  CompositeConnectorSource で kind ベースのルーティング。ConnectorCredentialStore で認証管理。
  fetchWithRetry で指数バックオフリトライ。環境変数ベースのクレデンシャル設定。
  関連:
  [packages/server/src/connectors/gmail-connector-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/gmail-connector-source.ts)
  [packages/server/src/connectors/slack-connector-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/slack-connector-source.ts)
  [packages/server/src/connectors/google-calendar-connector-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/google-calendar-connector-source.ts)
  [packages/server/src/connectors/line-works-connector-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/line-works-connector-source.ts)
  [packages/server/src/connectors/composite-connector-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/composite-connector-source.ts)

- [x] connector ごとの draft/read 制約を UI だけでなく connector 実装側で物理強制する
  完了:
  `CapabilityAwareConnectorSource` デコレータで ConnectorRegistry の capability を物理的に検証。
  `ConnectorOperationError` で種別/操作/プロファイルを型付きで報告。API ingest エンドポイントに統合済み (HTTP 403)。
  関連:
  [packages/server/src/connectors/capability-aware-connector-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/capability-aware-connector-source.ts)

## 2. Packet Enforcement

- [x] `TaskPacket.permissions.network` を prompt 以外でも実行時に制御する
  完了:
  `PermissionGuard.assertNetworkAllowed()` で network=none 時に `PermissionViolationError` を throw。
  Orchestrator の building_prompt フェーズで PermissionGuard を作成し制約をログ出力。
  関連:
  [packages/server/src/permission-guard.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/permission-guard.ts)

- [x] `TaskPacket.permissions.git` を prompt 以外でも実行時に制御する
  完了:
  `PermissionGuard.assertGitWriteAllowed()` で git=read_only 時に `PermissionViolationError` を throw。
  関連:
  [packages/server/src/permission-guard.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/permission-guard.ts)

- [x] `TaskPacket.tools.allow` を worker / agent process まで完全反映する
  完了:
  `filterToolsByPacket()` で AgentTool 配列を packet の allow list でフィルタリング。
  Orchestrator の building_prompt フェーズで PromptBuilder 登録済みツールを物理的にフィルタ。
  関連:
  [packages/server/src/permission-guard.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/permission-guard.ts)
  [packages/server/src/built-in-tools.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/built-in-tools.ts)

## 3. Executor Result Fidelity

- [x] executor result を task state bridge ではなく実行実態ベースで組み立てる
  完了:
  `ExecutionArtifacts` 型を shared に追加。`execution-artifacts.ts` で vitest/jest 出力パース、
  git HEAD SHA 収集、followUp 抽出を実装。WorkerTaskExecutor が実行中にエージェント出力を収集し、
  worker-task-complete に artifacts を付与。PacketResultBridge が実データを使用（フォールバック付き）。
  Orchestrator で pendingArtifacts Map を経由して worker→bridge 間のデータを受け渡し。
  関連:
  [packages/server/src/execution-artifacts.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/execution-artifacts.ts)
  [packages/shared/src/executor-result.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/executor-result.ts)

## 4. Memory Model

- [x] long-term memory の auto-promotion ルールを強化する
  完了:
  `isNoisyContent()` でノイズフィルタ（10文字未満/URLのみ/タイムスタンプのみ/絵文字のみ）を追加。
  `findSimilarLongTermEntry()` で正規化重複マージ（lowercase+trim+collapse whitespace）を実装。
  `PromotionCandidate` 型と confidence ベースの昇格パス追加（>=0.8: 自動、<0.8: レビューキュー）。
  AmbientStore に `listPromotionCandidates` / `savePromotionCandidate` を追加（全3実装対応）。
  関連:
  [packages/server/src/ambient-memory-service.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ambient-memory-service.ts)

- [x] generic `MemoryStore` と ambient memory の役割整理を行う
  完了:
  `memory-bridge.ts` で `syncMemoryEntryToAmbient()` を実装。agent の memory_save ツール実行時に
  MemoryEntry を ShortTermMemoryEntry に変換して AmbientStore に自動同期。tags から kind を推論
  (code→code_context, comm/slack/email→communication_context, event/meeting→event_context)。
  built-in-tools.ts の createMemoryTools に MemoryBridgeConfig を追加（後方互換）。
  関連:
  [packages/server/src/memory-bridge.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/memory-bridge.ts)
  [packages/server/src/built-in-tools.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/built-in-tools.ts)

## 5. Source of Truth Cleanup

- [x] Electron local control plane と server control plane の責務を整理する
  完了:
  `ServerControlPlaneClient` 同期契約を `packages/shared/src/control-plane.ts` に定義。
  サーバを権威 (authoritative) とし、リソースごとの同期方向を明確化:
  tasks/ambientTasks/sessions は server→client、inbox は client→server。
  Electron の LocalControlPlane はキャッシュ/オフラインフォールバックとして位置づけ。
  関連:
  [packages/shared/src/control-plane.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/control-plane.ts)

- [x] `TaskMarkdown` と `AmbientTask` の二重モデルを整理する
  完了:
  TaskMarkdown に `source_ambient_task_id?: string` (逆参照) と `source_type?: "inbox" | "ambient" | "manual"`
  (ディスクリミネータ) を追加。createTaskFromTaskPacket で provenance.taskId から自動設定。
  AmbientTask → TaskPacket → TaskMarkdown bridge を正式方針として固定。
  関連:
  [packages/shared/src/task-markdown.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-markdown.ts)
  [packages/server/src/task-markdown-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/task-markdown-manager.ts)

- [x] `ai/human triage` と `work/private/ambiguous routing` の役割分担を整理する
  完了:
  `TaskClassification` 統合型を `packages/shared/src/task-classification.ts` に定義。
  AmbientRouter の boundary (where) と TriageEngine の executionMode (how) を一つの型に統合。
  AmbientTask に `classification?: TaskClassification` フィールドを追加。
  関連:
  [packages/shared/src/task-classification.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-classification.ts)
  [packages/shared/src/ambient-task.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/ambient-task.ts)

---

## 6. 境界の可視化とレビュー（分類: A）

spec §6.4 分離要件 + §4.2 Ambiguous Desk + §3.1「境界を先に定義する」

- [ ] Work / Private / Ambiguous 境界の視覚的インジケーターをタスクリストに追加する
  バックエンドの `TaskClassification` は定義済み。UI 側でバッジやカラーで区別する。
  関連: `packages/shared/src/task-classification.ts`

- [ ] Ambiguous タスク専用レビューパネルを拡充する
  手動分類ボタン（Work/Private）、信頼度の上書き。
  既存: `packages/ui/src/AmbientReviewPanel.tsx`（基本実装のみ）

## 7. Enrichment / Evidence 表示（分類: A）

spec §10.1 タスクデータモデル + §2.1「必要な文脈を付与する」

- [ ] Enrichment / Evidence 表示 UI を作成する
  タスクのソースリンク、要約、次アクション候補、信頼度スコアを表示。
  spec §10.2 により AI 追記は enrichment フィールドに限定されるため、この UI がないと補足情報が見えない。

## 8. Long-term メモリ昇格 UI（分類: A）

spec §11.4「ユーザー確認」が昇格条件の一つ

- [ ] Long-term メモリ昇格の承認 UI を作成する
  Short-term → Long-term への昇格候補を一覧し、承認/却下する画面。
  `AmbientStore.listPromotionCandidates()` は実装済み。

## 9. Reconciliation Engine — Worker リカバリ（分類: B）

spec は障害回復を規定していないが、リモート実行の信頼性に直結する。

- [ ] `reconcileWorkerHealth()` を実装する
  Worker の heartbeat タイムアウトを検知し、切断された Worker のタスクを回収して retry_queued に戻す。
  関連: `packages/server/src/reconciliation-engine.ts`

- [ ] `reconcileExpiredLeases()` を実装する
  `LeaseManager.collectExpired()` を呼び出し、期限切れリースのタスクを回収・再ディスパッチする。
  関連: `packages/server/src/reconciliation-engine.ts`, `packages/server/src/lease-manager.ts`

## 10. その他 B 項目（分類: B）

- [ ] 境界別タスクフィルター — 「Work のみ」「Private のみ」「Ambiguous のみ」で絞り込み
- [ ] 実行監査ログ — 各実行でどの TaskPacket が使われたかを記録。§6.4 の監査ログ分離要件に関連
- [ ] Connector 認証フロー UI — 環境変数でも動くが UX 改善。Gmail / Slack / Calendar / LINE WORKS

---

## Suggested Priority

1. **境界の可視化とレビュー**（§6）— spec の設計原則「境界を先に定義する」の UI 反映
2. **Enrichment / Evidence 表示**（§7）— spec の中核価値「文脈を付与する」の可視化
3. **Long-term メモリ昇格 UI**（§8）— spec が要求する「ユーザー確認」の実現
4. **Reconciliation Engine**（§9）— リモート実行の信頼性
5. **その他 B 項目**（§10）— 運用判断で必要になったら

補足:

- C 項目（Worker ダッシュボード、Electron Worker モード、Task Packet 可視化、AI Enrichment 高度化、運用 CLI）は spec スコープ外のため TODO から除外した
- 将来必要になった場合は spec の改訂とあわせて再追加する
- `TODO.md` の完了済み項目や順序は、今後も仕様に合わせて遠慮なく書き換える
