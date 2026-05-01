# TODO

`ambient-agent-runtime-spec.md` を正本とした実装候補・履歴メモ。

重要:

- このファイルは「全部やるべき一覧」ではない
- 仕様と矛盾する TODO は実装対象ではなく、削除または書き換え対象とする
- 優先順位は `ambient-agent-runtime-spec.md` と `refactor-policy-table.md` に従う

## Current State

- `AmbientTask` / memory / `TaskPacket` schema はある
- `AmbientRouter` / `AmbientIntakeEvent` はある
- `WorkCrew` / `PrivateCrew` / `AmbiguousDesk` の最小責務分離はある
- `ambient-agent-runtime-spec.md` に「境界は固定し、その内側の profile / connector / credential / provider / tool / executor を抽象化する」方針を追加した
- ambient task / memory / connector config は server-side SQLite に保存される
- ambient store / connector config store は boundary ごとに物理分離されている
- Web は Electron bridge がなくても server の control-plane snapshot を読める
- `TaskPacket` は redaction / policy validation / runtime validation を一部行う
- remote dispatch は worker capability と task の `agent/network/git/filesystem/tools` を照合する
- read-only connector は mock source / file source から ambient ingest できる
- `LLMProviderConfig` / `ModelRef` は `ExecutionProfile` 経由で runtime に接続済み（`createAgentRunnerFromProfile()` で profile の runnerAdapter / defaultModelRef を使用）
- orchestrator は profile-aware dispatch を実装済み（`resolveAgentRunnerForTask()` でタスクごとの runner 選択、global runner フォールバック維持）
- `TaskPacket` に executionProfileRef / credentialScopeRef をオプショナルで追加済み
- connector / LLM credential は env resolver 中心で、profile-aware な `CredentialScope` にはなっていない

## Completion Summary

`ambient-agent-runtime-spec.md` の要求に基づく当初分類と現在の扱い。

### A. spec が明確に要求している（完了済み）

spec の中核価値（§2.1）と設計原則（§3）に直結するもの。

- 完了: 境界（Work/Private/Ambiguous）の視覚的表示 — §6.4 分離要件
- 完了: Ambiguous タスクのレビューワークフロー — §4.2 Ambiguous Desk の責務
- 完了: Enrichment / Evidence の表示 — §10.1 タスクデータモデル、§2.1 中核価値
- 完了: Long-term メモリ昇格の承認 UI — §11.4 昇格条件「ユーザー確認」
- 完了: 抽象化レイヤの導入 — §16 抽象化方針

### B. spec に沿うが必須ではない（完了または保留判断済み）

spec の意図には合致するが、明示的な要求ではないもの。

- 完了: Reconciliation Engine の Worker リカバリ — 耐障害性。spec §12 は実行能力を求めるが障害回復は規定なし
- 完了: 境界別タスクフィルター — 便利だが spec は分離を求めるのみ
- 完了: 実行監査ログ — §6.4 に監査ログの分離要件はあるが UI 閲覧は不要
- 保留: Connector 認証フロー UI — 環境変数でも spec は満たせる。UX 改善

### C. spec のスコープ外（除外済み）

spec に記載がない、または spec が意図的に未確定としている項目。

- 除外: Worker ダッシュボード UI — spec はタスク・境界の UI を求めるが Worker インフラ監視は言及なし
- 除外: Electron Worker モード統合 — spec §5.2 は「ローカル制御面」を求めるが Electron を Worker にすることは求めていない
- 除外: Task Packet 可視化（Redaction プレビュー、Permission 表示）— spec §7.4 は物理的強制を求めるが表示は不要
- 除外: AI Enrichment の高度化（LLM 要約、動的信頼度）— ヒューリスティクスでも spec は満たせる。信頼度しきい値は §18 で意図的に未確定
- 除外: 運用・CLI（ランチャー、ヘルスチェック、バッチインポート）— spec に記述なし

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

## 1.5 Abstracted Runtime Layers

spec §16 に基づき、`boundary` は固定しつつ、その内側の実装層を抽象化する。

- [x] `ClawProfile` の共有スキーマを定義する
  完了:
  `clawProfileSchema` を `packages/shared/src/claw-profile.ts` に定義。
  profileId, boundary, displayName, executionProfileId, credentialScopeId, connectorBindingIds, memoryScopeId, isDefault を持つ。
  12テスト追加。
  関連:
  [packages/shared/src/claw-profile.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/claw-profile.ts)

- [x] control plane snapshot を profile-aware に拡張する
  完了:
  `AmbientControlPlaneSnapshot` に `selectedProfile`, `availableProfiles`, `executionProfiles` を追加。
  関連:
  [packages/shared/src/ambient-control-plane.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/ambient-control-plane.ts)

- [x] `ExecutionProfile` スキーマを導入する
  完了:
  `executionProfileSchema` を `packages/shared/src/execution-profile.ts` に定義。
  runnerAdapter, defaultModelRef, sandboxPolicy, approvalPolicy, allowedTools, max*Permission, preferredTarget を持つ。
  18テスト追加。
  関連:
  [packages/shared/src/execution-profile.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/execution-profile.ts)

- [x] `CredentialScope` スキーマと resolver contract を導入する
  完了:
  `credentialScopeSchema` を `packages/shared/src/credential-scope.ts` に定義。
  scopeId, boundary, profileId, providerOrConnectorKind, accountIdentity, preferredStorage, envPrefix, configPath を持つ。
  13テスト追加。
  関連:
  [packages/shared/src/credential-scope.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/credential-scope.ts)

- [x] `ConnectorBinding` を `ConnectorConfiguration` から分離する
  完了:
  `connectorBindingSchema` を `packages/shared/src/connector-binding.ts` に定義。
  bindingId, connectorKind, boundary, accountId, workspaceId, label, allowedProfiles, allowedModes, enabled を持つ。
  13テスト追加。
  関連:
  [packages/shared/src/connector-binding.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/connector-binding.ts)

- [x] tool を capability つき registry として再定義する
  完了:
  `toolRegistryEntrySchema` と `BUILT_IN_TOOLS` 定数を `packages/shared/src/tool-registry.ts` に定義。
  toolId, displayName, safetyClass, canPatch, canTest, canExecuteCode, requiresNetwork, requiresFilesystem, requiresGit を持つ。
  claude_code, codex, shell, tests の4エントリを定義。22テスト追加。
  関連:
  [packages/shared/src/tool-registry.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/tool-registry.ts)

- [x] provider abstraction を runtime に接続する
  完了:
  `createAgentRunnerFromProfile()` で ExecutionProfile の runnerAdapter と defaultModelRef を runner 作成時に使用。
  config-loader に AIRLOCK_EXECUTION_PROFILES 環境変数を追加。
  関連:
  [packages/shared/src/llm-provider.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/llm-provider.ts)
  [packages/server/src/agent-runner-factory.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/agent-runner-factory.ts)
  [packages/server/src/config-loader.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/config-loader.ts)

- [x] process-wide `agentRunner` 依存を profile-aware dispatch に置き換える
  完了:
  `resolveExecutionProfile()` でタスクごとのプロファイル解決。
  orchestrator の `resolveAgentRunnerForTask()` でプロファイルベースの runner 選択。
  global runner へのフォールバック維持。
  関連:
  [packages/server/src/execution-profile-resolver.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/execution-profile-resolver.ts)
  [packages/server/src/orchestrator.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/orchestrator.ts)

- [x] `TaskPacket` に抽象化参照を入れるか判断する
  完了:
  TaskPacket に executionProfileRef / credentialScopeRef をオプショナルで追加。
  TaskMarkdown と PacketTaskRuntimeHints にも対応フィールド追加。
  redaction 不要（IDのみ）、既存バリデーション互換。
  関連:
  [packages/shared/src/task-packet.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-packet.ts)
  [packages/shared/src/task-markdown.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-markdown.ts)
  [packages/server/src/packet-task-runtime.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/packet-task-runtime.ts)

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

- [x] Work / Private / Ambiguous 境界の視覚的インジケーターをタスクリストに追加する
  完了:
  `BoundaryBadge` コンポーネントを作成。Work(青)/Private(コーラル)/Ambiguous(オレンジ) の色分けバッジ。
  confidence に応じてボーダースタイルを変化 (high=solid, medium=dashed, low=dotted)。
  `AmbientTaskList` と `AmbientReviewPanel` に統合。11テスト追加。
  関連:
  [packages/ui/src/BoundaryBadge.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/ui/src/BoundaryBadge.tsx)

- [x] Ambiguous タスク専用レビューパネルを拡充する
  完了:
  `AmbientReviewPanel` に BoundaryBadge、分類情報表示、境界色のピル型ボタン（仕事 Work / 私用 Private）を追加。
  関連:
  [packages/ui/src/AmbientReviewPanel.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/ui/src/AmbientReviewPanel.tsx)

## 7. Enrichment / Evidence 表示（分類: A）

spec §10.1 タスクデータモデル + §2.1「必要な文脈を付与する」

- [x] Enrichment / Evidence 表示 UI を作成する
  完了:
  `EnrichmentPanel` (要約、ゴール、期日候補、次アクション、関連リンク、返信ドラフト、調査メモ、信頼度)、
  `EvidenceList` (ソース種別バッジ付きエビデンス一覧)、
  `TaskDetailPanel` (統合詳細パネル) を作成。30テスト追加。
  関連:
  [packages/ui/src/EnrichmentPanel.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/ui/src/EnrichmentPanel.tsx)
  [packages/ui/src/EvidenceList.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/ui/src/EvidenceList.tsx)
  [packages/ui/src/TaskDetailPanel.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/ui/src/TaskDetailPanel.tsx)

## 8. Long-term メモリ昇格 UI（分類: A）

spec §11.4「ユーザー確認」が昇格条件の一つ

- [x] Long-term メモリ昇格の承認 UI を作成する
  完了:
  `MemoryPromotionPanel` コンポーネントを作成。昇格候補一覧、信頼度バー、boundary バッジ、承認/却下ボタン。
  `AmbientStore.listPromotionCandidates()` と連携。11テスト追加。
  関連:
  [packages/ui/src/MemoryPromotionPanel.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/ui/src/MemoryPromotionPanel.tsx)

## 9. Reconciliation Engine — Worker リカバリ（分類: B）

spec は障害回復を規定していないが、リモート実行の信頼性に直結する。

- [x] `reconcileWorkerHealth()` を実装する
  完了（以前のスプリントで実装済み — TODO.md の更新漏れ）:
  `ReconciliationEngine.reconcileWorkerHealth()` で 90 秒の heartbeat タイムアウトを検知し、
  切断 Worker のリースを revoke してタスクを回収。テスト済み。
  関連:
  [packages/server/src/reconciliation-engine.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/reconciliation-engine.ts)

- [x] `reconcileExpiredLeases()` を実装する
  完了（以前のスプリントで実装済み — TODO.md の更新漏れ）:
  `LeaseManager.collectExpired()` で期限切れリースを収集し再ディスパッチ。テスト済み。
  関連:
  [packages/server/src/reconciliation-engine.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/reconciliation-engine.ts)
  [packages/server/src/lease-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/lease-manager.ts)

## 10. その他 B 項目（分類: B）

- [x] 境界別タスクフィルター — 「Work のみ」「Private のみ」「Ambiguous のみ」で絞り込み
  完了:
  AmbientTaskList の Work/Private/Ambiguous トグルで実装済み。App.tsx で selectedBoundary による再フェッチと連動。
  関連:
  [packages/ui/src/AmbientTaskList.tsx](/packages/ui/src/AmbientTaskList.tsx)
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)

- [x] 実行監査ログ — 各実行でどの TaskPacket が使われたかを記録。§6.4 の監査ログ分離要件に関連
  完了:
  AuditLogEntry 型定義（shared）、InMemoryAuditLogStore（server）、approve/reject/hold/dispatch/complete アクションの記録、
  GET /api/v1/audit-log エンドポイント（boundary/taskId/limit フィルタ対応）、AuditLogPanel UI コンポーネント。
  関連:
  [packages/shared/src/audit-log.ts](/packages/shared/src/audit-log.ts)
  [packages/server/src/audit-log-store.ts](/packages/server/src/audit-log-store.ts)
  [packages/server/src/api.ts](/packages/server/src/api.ts)
  [packages/ui/src/AuditLogPanel.tsx](/packages/ui/src/AuditLogPanel.tsx)

- [x] Connector 認証フロー UI — defer:
  ConnectorConfigurationPanel / ReadOnlyConnectorPanel は結線済み。secret 入力 UI は Work / Private / Ambiguous の credential 境界と
  keychain / auth profile 設計が固まるまで実装しない。現時点では環境変数 credential と connector capability 設定を正とする。

- [x] profile 切り替え UI — defer:
  ClawProfile / ExecutionProfile / connector binding の型は shared に存在するが、boundary 配下の profile 切り替え UI は
  control plane の UX 改善であり、mobile autonomous の中核 TODO ではない。元タスク文面・記憶・認証の境界を崩さない
  profile store 設計後に再検討する。

- [x] provider / model 切り替え UI — defer:
  ExecutionProfile、provider / usage 型、UsageSummaryPanel、profile-aware dispatch は存在する。profile ごとの model 編集 UI は
  provider registry と credential resolver の統一方針が確定してから実装する。現時点では config / env による設定を正とする。

## 11. サーバー・クライアント結線（Integration Gaps）

§7, §8 等で UI コンポーネントやサーバー API は作成済みだったが、App.tsx との結線漏れを整理した履歴。

### 11.1 UI コンポーネントが未レンダリング（分類: A）

コンポーネントとサーバー API の両方が存在するが、App.tsx に組み込まれていない。

- [x] `TaskDetailPanel` / `EnrichmentPanel` / `EvidenceList` を App.tsx に結線する
  完了:
  AmbientTaskList に onSelectTask prop を追加し、タスク選択 → TaskDetailPanel 詳細表示のフローを実装。
  store.ts に selectedAmbientTaskId 状態を追加。App.tsx の tasks ビューで TaskDetailPanel を条件レンダリング。
  関連:
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)
  [packages/web-app/src/store.ts](/packages/web-app/src/store.ts)
  [packages/ui/src/AmbientTaskList.tsx](/packages/ui/src/AmbientTaskList.tsx)

- [x] `MemoryPromotionPanel` を App.tsx に結線し、サーバー API と接続する
  完了:
  api-client.ts に fetchPromotionCandidates / promoteMemory 関数を追加。
  store.ts に promotionCandidates 状態を追加。App.tsx の memory ビューで MemoryPromotionPanel をレンダリングし、
  GET /api/v1/ambient/memory/promotion-candidates で候補取得、POST /api/v1/ambient/memory/promote で昇格実行。
  サーバー側に promotion-candidates エンドポイントを追加（8テスト）。
  関連:
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)
  [packages/web-app/src/api-client.ts](/packages/web-app/src/api-client.ts)
  [packages/web-app/src/store.ts](/packages/web-app/src/store.ts)
  [packages/server/src/api.ts](/packages/server/src/api.ts)

### 11.2 サーバー API が UI から未使用（分類: B）

サーバーにエンドポイントがあるが、UI から呼ばれていない。

- [x] 短期メモリ作成 API を UI に接続する
  完了:
  ShortTermMemoryCreateForm コンポーネントを作成。App.tsx の memory ビューでレンダリング。
  apiClient.createShortTermMemory() で POST /api/v1/ambient/memory/short-term に接続。作成後に一覧を再取得。
  関連:
  [packages/ui/src/ShortTermMemoryCreateForm.tsx](/packages/ui/src/ShortTermMemoryCreateForm.tsx)
  [packages/web-app/src/api-client.ts](/packages/web-app/src/api-client.ts)
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)

- [x] コネクタ設定一覧取得を初期ロードに組み込む
  完了:
  control-plane snapshot 経由で connectorConfigurations が返却されるため、初期ロードおよび boundary 変更時に自動取得済み。
  buildAmbientControlPlaneSnapshot() が connectorConfigStore.list(boundary) を含む。調査で結線済みと判明。
  関連:
  [packages/server/src/api.ts](/packages/server/src/api.ts)
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)

- [x] タスク再割当 API を UI に接続する
  完了:
  apiClient.reassignTask() で POST /api/v1/tasks/:id/reassign に接続。
  TaskDetailPanel に AI実行/手動実行 ボタンを追加し、onReassign prop で App.tsx から呼び出し。再割当後に snapshot を再取得。
  関連:
  [packages/web-app/src/api-client.ts](/packages/web-app/src/api-client.ts)
  [packages/ui/src/TaskDetailPanel.tsx](/packages/ui/src/TaskDetailPanel.tsx)
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)

- [x] 手動リフレッシュを UI に接続する
  完了:
  dashboard ビューに手動更新ボタンを追加。apiClient.refresh() で POST /api/v1/refresh に接続。
  更新中の disabled 制御と「更新中...」ラベル表示。
  関連:
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)
  [packages/web-app/src/api-client.ts](/packages/web-app/src/api-client.ts)

### 11.3 WebSocket イベントが未処理（分類: B）

サーバーが配信しているが、クライアントがハンドルしていない。

- [x] `agent-log-stream` イベントを UI に反映する
  完了:
  ws-client.ts で agent-log-stream イベントを store.addAgentLog() にディスパッチ。
  AgentLogPanel コンポーネントを作成（タイムスタンプ・タスクID・メッセージのリアルタイム表示、自動スクロール、11テスト）。
  App.tsx の dashboard ビューにレンダリング。store.ts に agentLogs 状態と addAgentLog（500件上限リングバッファ）を追加。
  関連:
  [packages/ui/src/AgentLogPanel.tsx](/packages/ui/src/AgentLogPanel.tsx)
  [packages/web-app/src/ws-client.ts](/packages/web-app/src/ws-client.ts)
  [packages/web-app/src/store.ts](/packages/web-app/src/store.ts)

- [x] `usage-summary` イベントを UI に反映する
  完了:
  ws-client.ts で usage-summary イベントを store.setUsageSummary() にディスパッチ。
  UsageSummaryPanel コンポーネントを作成（プロバイダ別使用量バー、プラン表示、リセット時刻、警告表示、13テスト）。
  App.tsx の dashboard ビューにレンダリング。store.ts に usageSummary 状態と setUsageSummary を追加。
  関連:
  [packages/ui/src/UsageSummaryPanel.tsx](/packages/ui/src/UsageSummaryPanel.tsx)
  [packages/web-app/src/ws-client.ts](/packages/web-app/src/ws-client.ts)
  [packages/web-app/src/store.ts](/packages/web-app/src/store.ts)

- [x] `escalation` イベントの扱いを決める
  完了:
  サーバーで escalationReason ありの実行完了時に escalation イベントを WebSocket 配信。
  ws-client.ts で escalation イベントをハンドルし store.addEscalation() にディスパッチ（50件上限リングバッファ）。
  EscalationBanner コンポーネントで severity 別アラート表示（critical=赤, warning=黄, info=青）、一括解除ボタン。
  関連:
  [packages/ui/src/EscalationBanner.tsx](/packages/ui/src/EscalationBanner.tsx)
  [packages/web-app/src/ws-client.ts](/packages/web-app/src/ws-client.ts)
  [packages/web-app/src/store.ts](/packages/web-app/src/store.ts)
  [packages/web-app/src/App.tsx](/packages/web-app/src/App.tsx)

### 11.4 Worker 管理 UI（分類: C — spec スコープ外）

分散実行インフラの運用向け。spec §5 はタスク・境界の UI を求めるが Worker 監視は言及なし。

- [x] Worker 一覧・状態表示 (`GET /api/v1/workers`) — API 実装済み。管理 UI は spec スコープ外のため除外。
- [x] Worker ドレイン操作 (`POST /api/v1/workers/:id/drain`) — API 実装済み。管理 UI は spec スコープ外のため除外。
- [x] リース一覧表示 (`GET /api/v1/leases`) — API 実装済み。管理 UI は spec スコープ外のため除外。

---

## Suggested Priority

1. ~~**抽象化レイヤの基礎型**（§1.5）~~ — 完了: 型定義 + テスト 78件
2. ~~**process-wide 実装の profile-aware 化**（§1.5）~~ — 完了: profile-aware dispatch + provider runtime 接続 + TaskPacket 抽象化参照
3. ~~**境界の可視化とレビュー**（§6）~~ — 完了: BoundaryBadge + レビューパネル拡充
4. ~~**Enrichment / Evidence 表示**（§7）~~ — 完了: コンポーネント作成 + App.tsx 結線 (§11.1)
5. ~~**Long-term メモリ昇格 UI**（§8）~~ — 完了: コンポーネント作成 + App.tsx 結線 + API 接続 (§11.1)
6. ~~**Reconciliation Engine**（§9）~~ — 以前のスプリントで完了済み
7. ~~**サーバー・クライアント結線**（§11.1）~~ — 完了: TaskDetailPanel / MemoryPromotionPanel を App.tsx に結線、promotion-candidates API 追加
8. ~~**WebSocket イベント活用**（§11.3）~~ — 完了: AgentLogPanel / UsageSummaryPanel / EscalationBanner 作成、agent-log-stream / usage-summary / escalation ハンドリング
9. ~~**その他 B 項目**（§10, §11.2）~~ — 完了: 境界別タスクフィルター、実行監査ログ、短期メモリ作成UI、コネクタ設定初期ロード、タスク再割当UI、手動リフレッシュUI

補足:

- C 項目（Worker ダッシュボード、Electron Worker モード、Task Packet 可視化、AI Enrichment 高度化、運用 CLI）は spec スコープ外のため TODO から除外した
- 将来必要になった場合は spec の改訂とあわせて再追加する
- `TODO.md` の完了済み項目や順序は、今後も仕様に合わせて遠慮なく書き換える
- `boundary` 自体を任意 namespace に抽象化する項目は、spec §16 に反するため TODO に入れない
