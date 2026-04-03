# TODO

`ambient-agent-runtime-spec.md` と現行実装のギャップを、実装順に整理した TODO。

## Summary

- 現状は `Phase 1` の schema / UI 基盤はかなり入っている
- ただし `Phase 2-4` の運用フローは未接続な箇所が多い
- 特に `Router`、boundary ごとの crew、memory 昇格、connector enforcement が未実装

## Already In Place

- `AmbientTask` schema は概ね仕様どおり
- short-term / long-term memory schema はある
- `TaskPacket` schema はある
- Electron 側の `LocalControlPlane` と SQLite 永続化はある
- local / remote executor の基盤はすでにある

関連ファイル:

- [ambient-agent-runtime-spec.md](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md)
- [packages/shared/src/ambient-task.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/ambient-task.ts)
- [packages/shared/src/ambient-memory.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/ambient-memory.ts)
- [packages/shared/src/task-packet.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-packet.ts)
- [packages/electron-app/src/local-control-plane.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane.ts)
- [packages/server/src/worker-task-executor.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/worker-task-executor.ts)

## Phase 2: Local Control Plane / Router

- [ ] `Router` を実装する
  仕様:
  [ambient-agent-runtime-spec.md#L109](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L109)
  [ambient-agent-runtime-spec.md#L675](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L675)
  現状:
  サーバー triage は `ai / human` 判定であり、`work / private / ambiguous` への routing ではない。
  関連:
  [packages/server/src/triage-engine.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/triage-engine.ts)
  [packages/shared/src/inbox-entry.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/inbox-entry.ts)

- [ ] `InboxEntry` とは別に boundary-aware な intake event を導入する
  必要な分類軸:
  connector 種別 / accountId / workspace 識別子 / 明示ルール / 確信度
  現状:
  `InboxEntry` は `repo` / `host` / `mode(ai|human)` しか持たない。
  関連:
  [packages/shared/src/inbox-entry.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/inbox-entry.ts)

- [ ] 曖昧なものを安全側で `ambiguous` に送る server-side ルールを実装する
  仕様:
  [ambient-agent-runtime-spec.md#L242](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L242)
  [ambient-agent-runtime-spec.md#L691](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L691)
  現状:
  Electron のテキスト入力では `@ambiguous` を扱えるが、server 側の runtime には ambiguous routing がない。
  関連:
  [packages/electron-app/src/text-intake.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/text-intake.ts)

- [ ] `Work Crew` / `Private Crew` / `Ambiguous Desk` の責務を実装コードとして分離する
  仕様:
  [ambient-agent-runtime-spec.md#L125](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L125)
  [ambient-agent-runtime-spec.md#L148](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L148)
  現状:
  boundary を持つデータはあるが、crew ごとの観測・補足・保存・dispatch は別クラスとして存在しない。

## Phase 2: Structured Storage

- [ ] ambient task / memory の server-side 正本ストアを実装し、通常フローから保存する
  仕様:
  [ambient-agent-runtime-spec.md#L358](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L358)
  [ambient-agent-runtime-spec.md#L396](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L396)
  現状:
  `AmbientStore` は in-memory 実装のみで、list API はあるが save 経路がつながっていない。
  関連:
  [packages/server/src/ambient-store.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ambient-store.ts)
  [packages/server/src/api.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/api.ts)
  [packages/server/src/index.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/index.ts)

- [ ] SQLite を ambient runtime の正本として使うか、Electron SQLite と server store の責務を整理する
  現状:
  Electron 側には SQLite 保存があるが、server 側 ambient runtime と同期していない。
  関連:
  [packages/electron-app/src/local-control-plane-store.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane-store.ts)

- [ ] task Markdown sidecar の位置づけを整理する
  仕様:
  structured backend が正本で、Markdown は sidecar。
  現状:
  実行系は依然として `TaskMarkdown` が主で、ambient task とは別モデルになっている。
  関連:
  [packages/server/src/task-markdown-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/task-markdown-manager.ts)
  [packages/shared/src/task-markdown.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-markdown.ts)

## Phase 2: Enrichment / Evidence / Approval

- [ ] `AmbientTask` の enrichment / evidence を生成・更新する実処理を実装する
  仕様:
  [ambient-agent-runtime-spec.md#L417](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L417)
  現状:
  text intake では初期値を入れるだけで、追加 enrichment や evidence 収集はない。
  関連:
  [packages/electron-app/src/text-intake.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/text-intake.ts)

- [ ] original text を不変に保つ mutation policy を実装レベルで保証する
  仕様:
  [ambient-agent-runtime-spec.md#L444](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L444)
  現状:
  schema 上は分離されているが、append-only 監査や差分履歴はない。

- [ ] approval queue と ambiguous queue の server-side 運用を実装する
  現状:
  Electron のローカル snapshot では derive しているが、サーバーの ambient runtime には統合されていない。
  関連:
  [packages/electron-app/src/local-control-plane.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane.ts)

## Phase 2-3: Memory Model

- [ ] short-term memory の TTL 失効を実装する
  仕様:
  [ambient-agent-runtime-spec.md#L467](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L467)
  現状:
  `expiresAt` field はあるが、清掃ジョブも参照制御もない。
  関連:
  [packages/shared/src/ambient-memory.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/ambient-memory.ts)

- [ ] short-term から long-term への昇格ルールを実装する
  仕様:
  [ambient-agent-runtime-spec.md#L509](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L509)
  条件:
  反復観測 / ユーザー確認 / 安定事実の高信頼抽出
  現状:
  `observedCount` と `promotedFrom` は schema にあるが、昇格処理がない。

- [ ] Work / Private の memory store を論理的にも物理的にも分離する
  仕様:
  [ambient-agent-runtime-spec.md#L517](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L517)
  現状:
  boundary field によるフィルタはあるが、保存基盤は単一 store / 単一 namespace に近い。
  関連:
  [packages/server/src/ambient-store.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/ambient-store.ts)
  [packages/electron-app/src/local-control-plane-store.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane-store.ts)

- [ ] generic `MemoryStore` と ambient memory model の責務を整理する
  現状:
  built-in tool は boundary-aware でない generic key-value memory を使っており、ambient memory model と別物になっている。
  関連:
  [packages/server/src/built-in-tools.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/built-in-tools.ts)
  [packages/shared/src/memory.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/memory.ts)

## Phase 3: Task Packet / Executor Integration

- [ ] `TaskPacket` から executor 実行時に `permissions/tools/outputs/memoryRefs` を本当に適用する
  仕様:
  [ambient-agent-runtime-spec.md#L639](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L639)
  現状:
  enqueue 時に schema validate するだけで、runner は workflow config の approval/sandbox しか見ていない。
  関連:
  [packages/server/src/api.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/api.ts)
  [packages/server/src/orchestrator.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/orchestrator.ts)
  [packages/server/src/codex-runner.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/codex-runner.ts)
  [packages/server/src/claude-code-runner.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/claude-code-runner.ts)

- [ ] `TaskPacket` の redaction rule を強制する packet builder / validator を作る
  仕様:
  [ambient-agent-runtime-spec.md#L631](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L631)
  現状:
  packet は UI 入力ベースで構築され、機械的な最小化や禁止フィールド検査がない。
  関連:
  [packages/shared/src/task-packet-factory.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/task-packet-factory.ts)
  [packages/web-app/src/App.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/web-app/src/App.tsx)

- [ ] `repo.path` を basename に潰さず保持する設計に改める
  現状:
  packet から task 化すると `repo` が sanitize 済みディレクトリ名になり、元の repo path が実行時に失われる。
  影響:
  既存ローカル repo を直接使う契約とズレる。
  関連:
  [packages/server/src/task-markdown-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/task-markdown-manager.ts)
  [packages/server/src/workspace-manager.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/workspace-manager.ts)

- [ ] executor result を実行実態から組み立てる
  仕様:
  [ambient-agent-runtime-spec.md#L650](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L650)
  現状:
  `packet-result-bridge` は task state 遷移から固定文言の summary を作るだけで、patch/test/followUps が入らない。
  関連:
  [packages/server/src/packet-result-bridge.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/packet-result-bridge.ts)

- [ ] worker / runner から verification result, patchRef, followUps を収集する
  現状:
  worker は `succeeded/failed` と token usage 中心で、仕様の構造化結果に届いていない。
  関連:
  [packages/server/src/worker-task-executor.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/server/src/worker-task-executor.ts)
  [packages/shared/src/executor-result.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/executor-result.ts)

## Phase 3: Dispatch Policy

- [ ] crew 側で local / remote / none を自動決定する dispatch policy を実装する
  仕様:
  [ambient-agent-runtime-spec.md#L695](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L695)
  [ambient-agent-runtime-spec.md#L703](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L703)
  現状:
  Web UI でユーザーが executionTarget を選んで packet を投げるだけ。
  関連:
  [packages/web-app/src/App.tsx](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/web-app/src/App.tsx)

- [ ] `preferredExecution` と actual dispatch の同期を実装する
  現状:
  `AmbientTask.dispatch.preferredExecution` は schema にはあるが、executor dispatch と接続されていない。
  関連:
  [packages/shared/src/ambient-task.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/ambient-task.ts)

## Phase 4: Connector Capability / Enforcement

- [ ] read-only communication connector を実装する
  対象:
  work/private email, Slack, calendar, LINE WORKS
  仕様:
  [ambient-agent-runtime-spec.md#L313](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L313)
  [ambient-agent-runtime-spec.md#L333](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L333)
  現状:
  connector config の型と UI だけがあり、実際の connector 実装はない。

- [ ] connector capability を prompt ではなく実行権限として強制する
  仕様:
  [ambient-agent-runtime-spec.md#L307](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L307)
  現状:
  `isConnectorActionAllowed` はローカル state を参照するだけで、server / runner / tool 実行に反映されない。
  関連:
  [packages/electron-app/src/local-control-plane.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/electron-app/src/local-control-plane.ts)
  [packages/shared/src/connector-capability.ts](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/packages/shared/src/connector-capability.ts)

- [ ] Work / Private で connector config, tokens, logs, storage namespace を分離する
  仕様:
  [ambient-agent-runtime-spec.md#L249](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md#L249)
  現状:
  boundary field はあるが、物理的な分離までには至っていない。

## Cleanup / Design Decisions

- [ ] `TaskMarkdown` 中心の既存 orchestrator と `AmbientTask` 中心の新 runtime をどう接続するか決める
  選択肢:
  1. `AmbientTask -> TaskPacket -> TaskMarkdown` を正式な bridge とする
  2. orchestrator 自体を boundary-aware task モデルへ寄せる

- [ ] Electron の local control plane を正本にするか、server を正本にするか決める
  現状:
  両方に state があり、責務境界が曖昧。

- [ ] `ai/human` triage と `work/private/ambiguous` routing の責務を分けて整理する
  現状:
  名前も役割も異なる判定が混在している。

## Suggested Order

1. `Router` と boundary-aware intake event を入れる
2. ambient task / memory の server-side 永続化をつなぐ
3. crew ごとの責務を分離して enrichment / approval を実装する
4. `TaskPacket` を executor に本当に効かせる
5. dispatch policy を自動化する
6. connector の read-only 実装と capability enforcement を入れる
