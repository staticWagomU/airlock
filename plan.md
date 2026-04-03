# Memory Auto-Promotion 強化 + MemoryStore 統合 計画

## 完了

### Phase 1: Shared 型定義 (PromotionCandidate) -- DONE
- `packages/shared/src/ambient-memory.ts` に `PromotionCandidate` 型・スキーマ追加
- `packages/shared/src/index.ts` にエクスポート追加
- テスト: `packages/shared/src/__tests__/ambient-memory.test.ts` (8 tests)

### Phase 2: Noise Filtering -- DONE
- `isNoisyContent()` と `NOISY_CONTENT_PATTERNS` を `ambient-memory-service.ts` に追加
- `autoPromoteShortTermMemory` にノイズフィルタ統合
- テスト: `ambient-memory-service.test.ts` (9 isNoisyContent tests + 1 integration)

### Phase 3: Duplicate Merge Policy -- DONE
- `findSimilarLongTermEntry()` を `ambient-memory-service.ts` に追加
- `promoteShortTermMemory` に正規化重複マージ統合
- テスト: `ambient-memory-service.test.ts` (4 findSimilar tests + 1 merge test)

### Phase 4: User Confirmation Path (Confidence-based) -- DONE
- `AmbientStore` に `listPromotionCandidates` / `savePromotionCandidate` 追加 (全3実装)
- 高 confidence (>0.8) → 自動昇格、低 → PromotionCandidate としてキュー
- テスト: `ambient-memory-service.test.ts` (3 confidence tests)

### Phase 5: MemoryStore → Ambient Memory Bridge -- DONE
- `packages/server/src/memory-bridge.ts` 新規作成
- `built-in-tools.ts` の `memory_save` にブリッジ呼び出し追加
- テスト: `memory-bridge.test.ts` (8 tests) + `built-in-tools.test.ts` (2 tests)

## テスト総数
- shared: 316 tests (8 new)
- server ambient-memory-service: 22 tests (18 new/modified)
- server memory-bridge: 8 tests (new)
- server built-in-tools: 17 tests (2 new)
