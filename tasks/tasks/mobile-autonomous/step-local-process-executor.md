# LocalProcessExecutor Adapter Design

Status: Decision
Date: 2026-05-01

## Decision

`worker-task-executor` は `Executor` interface の薄い wrapper にはしない。
既存 worker 経路は task markdown / lease / agent runner lifecycle を中心にした orchestration 実装であり、Mobile Autonomous Work の Run 単位 executor とは責務が違う。

LocalProcessExecutor を作る場合は、既存 worker 経路を置き換えるのではなく、別 stream で stateful adapter として実装する。

## Step 1.6 Gaps

既存 worker 経路と新 `Executor` interface の主な gap:

- push 型 dispatch と pull 型 worker の違い
- `leaseToken` / task id 中心と `runId` 中心の違い
- `resume(runId, prompt)` の概念が既存 worker にない
- cursor 付き log API がない
- `AmbientTask 1:N Run` 関係を保持しない
- `ExecutorStartRequest` と worker task markdown の request shape が違う

## Adapter Responsibilities

LocalProcessExecutor は少なくとも以下を自前で持つ。

- run registry: `runId -> child process / workspace / prompt / timestamps`
- log buffer: cursor 付き `logs(runId, cursor)` を返せる append-only buffer
- resume strategy: 既存 process に stdin 投入するか、新 process を起こすかを executor ごとに定義
- stop strategy: stop reason を RunStore / ProgressSink に残し、process を止める
- lifecycle bridge: queued / preparing / running / failed / done / cancelled を RunStore に反映

## MVP Scope

MVP では LocalProcessExecutor は実装しない。

理由:

- SshPcExecutor が mobile autonomous の主要経路であり、remote 長時間実行の検証価値が高い
- 既存 worker 経路は既に動いており、薄い wrapper 化は regression risk が高い
- LocalProcessExecutor は run registry / log cursor / resume を含む独立 adapter として実装する必要がある

再評価タイミング:

- SshPcExecutor の manual e2e 後
- GitHub Issue / Obsidian Inbox / Web UI intake が RunStore 経路に乗った後
- 既存 worker 経路を RunStore lifecycle に統合する必要が出た時
