# TODO.md 並列実装計画 - 完了記録

## Stream 1: Connector 物理制約の強制 -- DONE
- `CapabilityAwareConnectorSource` デコレータ追加
- `ConnectorOperationError` 型付きエラー
- API ingest エンドポイント統合 (HTTP 403)

## Stream 2: Packet Runtime Enforcement -- DONE
- `PermissionGuard` クラス (network/git/tools)
- `PermissionViolationError` 構造化エラー
- `filterToolsByPacket` ツールフィルタリング
- Orchestrator 統合

## Stream 3: Executor Result Fidelity -- DONE
- `ExecutionArtifacts` 型 (shared)
- `execution-artifacts.ts` パーサー (vitest/jest/git)
- WorkerTaskExecutor → WorkerMessageHandler → PacketResultBridge 配線
- pendingArtifacts Map で結果伝播

## Stream 4: Memory Auto-Promotion 強化 + MemoryStore 統合 -- DONE
- `PromotionCandidate` 型 (shared)
- `isNoisyContent()` ノイズフィルタ
- `findSimilarLongTermEntry()` 重複マージ
- Confidence-based user confirmation path
- `memory-bridge.ts` MemoryStore → AmbientStore 同期

## Stream 5: Source of Truth 整理 -- DONE
- `source_ambient_task_id` / `source_type` 双方向リンク
- `TaskClassification` 統合型
- `ServerControlPlaneClient` 同期契約
