## プロジェクト概要
Symphony - 個人向けアンビエントコーディングオーケストレーター
詳細は research.md、デザイン方針は persona.md を参照。

## 技術スタック
- 言語: TypeScript (strict mode)
- サーバー: Node.js + Hono
- UI: React + Tailwind CSS
- パッケージ管理: pnpm monorepo
- テスト: vitest
- リンター: biome

## monorepo 構成
packages/
├── server/       # Orchestrator, AmbientMonitor, TriageEngine, AgentRunner
├── shared/       # 型定義, バリデーション (zod), プロトコル定義
├── ui/           # 共有 React コンポーネント
├── electron-app/ # Electron 固有
└── web-app/      # Web 版（スマホ対応）

## 開発ルール
- TDD: テストを先に書く
- 各パッケージは独立してビルド・テスト可能にする
- shared パッケージの型を正本とし、server/ui 双方がそれを参照する
- コミットは Conventional Commits 形式
- Codex にレビューさせる

## コードレビュー
- `codex review` コマンドでレビューを依頼する
- レビュー指摘は対応してから次の作業に進む

## デザイン
- persona.md のデザイン方針に従う
- sizu.me 基調（70%）: 余白、静けさ、アウトラインボタン
- nani.now 補助（20%）: アイスブルー、角丸カード
- prizm.pw 点描（10%）: ピル型ボタン、選択の気軽さ


Obsidian Vaultにあるtodo.txtは ~/MyLife/todo.txt にあります
