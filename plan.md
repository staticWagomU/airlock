# Source of Truth 整理: 双方向リンク + モデル統合

## Phase 1: TaskMarkdown 拡張 (shared)
- [x] RED: source_ambient_task_id / source_type テスト追加
- [x] GREEN: task-markdown.ts にフィールド追加
- [x] REFACTOR: 型 export 確認

## Phase 2: TaskMarkdownManager 拡張 (server)
- [x] RED: createTaskFromTaskPacket / createTaskFromInboxEntry テスト追加
- [x] GREEN: manager にフィールド設定追加
- [x] REFACTOR: 既存テスト確認

## Phase 3: TaskClassification 型 (shared - new)
- [x] RED: task-classification.test.ts 新規
- [x] GREEN: task-classification.ts 新規
- [x] REFACTOR: export 確認

## Phase 4: AmbientTask に classification 追加 (shared)
- [x] RED: ambient-task classification テスト
- [x] GREEN: ambientTaskSchema 拡張
- [x] REFACTOR

## Phase 5: ServerControlPlaneClient 型 (shared - new)
- [x] RED: control-plane.test.ts
- [x] GREEN: control-plane.ts
- [x] REFACTOR: export + ドキュメント

## Test Results
- shared: 342 tests passed (18 suites)
- server: 29 tests passed in task-markdown-manager (non-sqlite tests all pass)
