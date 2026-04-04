# AGENTS.md

## Source Of Truth

このリポジトリのプロダクト方針と運用境界の正本は
[ambient-agent-runtime-spec.md](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md)
です。

以下は補助資料として扱ってください。

- `TODO.md`: 実装候補と残課題の整理。仕様の正本ではない
- `design-ambient-agent.md`: 過去の設計メモを含む。実行基盤寄り
- `plan.md`, `PLANS.md`: 作業計画メモ。現行方針より古い内容を含みうる
- `WORKFLOW.md`: executor 用のワークフロープロンプト。プロダクト全体の思想ではない
- `SPEC.md`: Symphony 由来の実行基盤仕様。アンビエント制御面の正本ではない

## Interpretation Rules

- `Work / Private / Ambiguous` の境界を最優先で守る
- コーディング実行基盤は共有してよいが、文脈、記憶、認証、権限は共有しない
- 元のタスク文面は上書きせず、AI補足は enrichment として別管理する
- 仕事側のコミュニケーションは read / draft 中心で扱い、send は自動化しない
- `TODO.md` に仕様と矛盾する項目があれば、仕様を優先し、TODO を修正対象とみなす

## Current Architectural Direction

- `packages/electron-app`: Local Control Plane Host
- `packages/web-app`: Control Plane UI
- `packages/ui`: Control Plane Component Library
- `packages/shared`: Ambient Agent domain model and executor contract
- `packages/server`: Shared Coding Executor Server

`refferencies/symphony/` は製品全体の土台ではなく、主に executor 実装の参考です。
