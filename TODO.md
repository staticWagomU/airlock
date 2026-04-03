# TODO

`ambient-agent-runtime-spec.md` に対して、まだ残っている実装差分だけを整理した TODO。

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

## Suggested Next Order

1. 実 connector 実装を 1 つ入れる
2. network/git/tools の物理 enforcement を強める
3. executor result を実行実態ベースにする
4. Electron と server の正本整理を決める
