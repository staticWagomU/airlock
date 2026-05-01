## プロジェクト概要
このリポジトリは、仕事と私用の境界を持つ個人向けアンビエントエージェントを実装する。

最優先の正本は [ambient-agent-runtime-spec.md](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md)。
詳細設計の整理は [refactor-policy-table.md](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/refactor-policy-table.md) を参照。

補助資料:
- `design-ambient-agent.md`: 実行基盤寄りの過去設計
- `plan.md`, `PLANS.md`: 計画メモ
- `TODO.md`: 実装候補と履歴の整理。仕様の正本ではない
- `WORKFLOW.md`: executor 用ワークフロープロンプト

## 技術スタック
- 言語: TypeScript (strict mode)
- サーバー: Node.js + Hono
- UI: React + Tailwind CSS
- パッケージ管理: pnpm monorepo
- テスト: vitest
- リンター: biome

## monorepo 構成
packages/
├── server/       # Shared Coding Executor Server
├── shared/       # Ambient Agent 型定義, 契約, バリデーション
├── ui/           # Control Plane UI コンポーネント
├── electron-app/ # Local Control Plane Host
└── web-app/      # Control Plane UI

## 開発ルール
- TDD: テストを先に書く
- 各パッケージは独立してビルド・テスト可能にする
- shared パッケージの型を正本とし、server/ui 双方がそれを参照する
- コミットは Conventional Commits 形式
- Codex にレビューさせる
- `TODO.md` は参考であり、仕様と矛盾する場合は更新する
- `refferencies/symphony/` は executor 実装の参考として扱い、製品全体の思想の正本にはしない

## 実装原則
- `Work / Private / Ambiguous` 境界を壊さない
- コーディング実行基盤は共有してよいが、記憶・権限・認証は共有しない
- 元の task text は保持し、AI 追記は enrichment として別管理する
- 仕事側の外部コミュニケーションは read / draft を中心とし、送信自動化はしない

## コードレビュー
- `codex review` コマンドでレビューを依頼する
- レビュー指摘は対応してから次の作業に進む

## デザイン
- persona.md のデザイン方針に従う
- sizu.me 基調（70%）: 余白、静けさ、アウトラインボタン
- nani.now 補助（20%）: アイスブルー、角丸カード
- prizm.pw 点描（10%）: ピル型ボタン、選択の気軽さ


Obsidian Vaultにあるtodo.txtは ~/MyLife/todo.txt にあります
