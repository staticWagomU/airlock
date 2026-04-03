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

- [ ] Email / Slack / Calendar / LINE WORKS の実データ取得コネクタを実装する
  現状:
  server は `MockReadOnlyConnectorSource` と `FileReadOnlyConnectorSource` しか持たない
  残作業:
  実 API / 実アカウント認証 / ページング / 差分取得 / エラー回復
  関連:
  [packages/server/src/connectors/mock-read-only-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/mock-read-only-source.ts)
  [packages/server/src/connectors/file-read-only-source.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/connectors/file-read-only-source.ts)

- [ ] connector ごとの draft/read 制約を UI だけでなく connector 実装側で物理強制する
  現状:
  capability チェックは server API 入口まで
  残作業:
  connector 実装が send/write をそもそも expose しない構造にする

## 2. Packet Enforcement

- [ ] `TaskPacket.permissions.network` を prompt 以外でも実行時に制御する
  現状:
  `network=none` は local では拒否、remote では worker capability 照合まで
  残作業:
  実 runner / worker 実行環境で no-network / limited-network を物理的に enforce
  関連:
  [packages/server/src/orchestrator.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/orchestrator.ts)
  [packages/server/src/dispatch-strategy.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/dispatch-strategy.ts)

- [ ] `TaskPacket.permissions.git` を prompt 以外でも実行時に制御する
  現状:
  local read-only sandbox では `branch_write` task を拒否するが、full git policy の enforcement はない
  残作業:
  branch write 可否を runner / worker 実行時に強制する

- [ ] `TaskPacket.tools.allow` を worker / agent process まで完全反映する
  現状:
  packet -> `task.agent` / worker capability 照合まではある
  残作業:
  agent process に渡すツール集合を実際に制限する
  関連:
  [packages/server/src/task-packet-runtime-policy.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/task-packet-runtime-policy.ts)
  [packages/server/src/packet-task-runtime.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/packet-task-runtime.ts)

## 3. Executor Result Fidelity

- [ ] executor result を task state bridge ではなく実行実態ベースで組み立てる
  現状:
  `packet-result-bridge` は state 遷移ベースで summary を作るだけ
  残作業:
  patch ref / test result / followUps / approval issues を runner/worker から返す
  関連:
  [packages/server/src/packet-result-bridge.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/packet-result-bridge.ts)
  [packages/server/src/worker-task-executor.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/worker-task-executor.ts)
  [packages/shared/src/executor-result.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/executor-result.ts)

## 4. Memory Model

- [ ] long-term memory の auto-promotion ルールを強化する
  現状:
  反復観測ベースの最小 auto-promotion はある
  残作業:
  ユーザー確認ベース昇格 / 安定 fact 抽出 / noisy content の除外 / duplicate merge policy
  関連:
  [packages/server/src/ambient-memory-service.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ambient-memory-service.ts)

- [ ] generic `MemoryStore` と ambient memory の役割整理を行う
  現状:
  `MemoryStore` は別系統で残っている
  残作業:
  built-in memory tools を ambient memory とどう接続するか決める
  関連:
  [packages/shared/src/memory.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/memory.ts)
  [packages/server/src/built-in-tools.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/built-in-tools.ts)

## 5. Source of Truth Cleanup

- [ ] Electron local control plane と server control plane の責務を整理する
  現状:
  server 側を正本に寄せているが、Electron 側にも独自 state/store が残る
  残作業:
  どこまで server 正本へ寄せるか、offline fallback を残すかを決める
  関連:
  [packages/electron-app/src/local-control-plane.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane.ts)
  [packages/electron-app/src/local-control-plane-store.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane-store.ts)
  [packages/server/src/api.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/api.ts)

- [ ] `TaskMarkdown` と `AmbientTask` の二重モデルを整理する
  現状:
  `AmbientTask -> TaskPacket -> TaskMarkdown` bridge は機能している
  残作業:
  これを正式方針として固定するか、orchestrator を ambient-aware に寄せるか決める
  関連:
  [packages/server/src/task-markdown-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/task-markdown-manager.ts)
  [packages/shared/src/task-markdown.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-markdown.ts)

- [ ] `ai/human triage` と `work/private/ambiguous routing` の役割分担を整理する
  現状:
  routing 側は整ってきたが、旧 triage 系はまだ別概念で残る
  関連:
  [packages/server/src/triage-engine.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/triage-engine.ts)
  [packages/server/src/ambient-router.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ambient-router.ts)

## Suggested Next Order

1. 実 connector 実装を 1 つ入れる
2. network/git/tools の物理 enforcement を強める
3. executor result を実行実態ベースにする
4. Electron と server の正本整理を決める
