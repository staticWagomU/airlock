# Symphony 実装計画

## 完了済み

### Connector Real Integration -- DONE
- GmailConnectorSource / SlackConnectorSource / GoogleCalendarConnectorSource / LineWorksConnectorSource
- CompositeConnectorSource (kind ベースルーティング + fallback)
- ConnectorCredentialStore + buildCredentialsFromEnv
- fetchWithRetry (指数バックオフ + Retry-After)
- 41テスト追加、3バグ修正

### 以前の完了分
- Stream 1: Connector 物理制約の強制
- Stream 2: Packet Runtime Enforcement
- Stream 3: Executor Result Fidelity
- Stream 4: Memory Auto-Promotion 強化 + MemoryStore 統合
- Stream 5: Source of Truth 整理

---

## 進行中: LLM Provider Abstraction + 認証管理 + Usage 監視

OpenClaw のパターンを参考に、Symphony に統一的な LLM プロバイダ層を導入する。

### 目標

1. **プロバイダ抽象化** — OpenAI / Anthropic / ChatGPT サブスク等を統一インターフェースで扱う
2. **認証管理** — 環境変数 → Config → Auth Profile の多層解決チェーン
3. **Usage 監視** — サブスクの残り枠をリアルタイム監視しタスクディスパッチに反映

### 現状の問題点
- `CodexRunner` が `MockOpenAIClient` をハードコード（実 API 未接続）
- Triage と Codex で API Key が別管理
- プロバイダ追加に新 Runner クラス作成が必要
- Usage / Rate Limit の監視なし

### アーキテクチャ

#### Layer 1: Provider Types（shared パッケージ）

```
packages/shared/src/
  llm-provider.ts          # LLMProviderConfig, ModelRef, LLMModelDefinition
  llm-usage.ts             # UsageWindow, ProviderUsageSnapshot
```

```typescript
type ModelRef = `${string}/${string}`;  // "openai/gpt-4o-mini"

type LLMApiType =
  | "openai-completions"       // Chat Completions API
  | "openai-responses"         // Responses API (Codex)
  | "anthropic-messages";      // Messages API

type LLMAuthMode = "api-key" | "oauth" | "token";

type LLMProviderConfig = {
  id: string;
  api: LLMApiType;
  baseUrl: string;
  auth: LLMAuthMode;
  models: LLMModelDefinition[];
};

type LLMModelDefinition = {
  id: string;
  contextWindow?: number;
  maxTokens?: number;
};

type UsageProviderId = "openai" | "openai-codex" | "anthropic";

type UsageWindow = {
  label: string;           // "3h", "24h", "Week"
  usedPercent: number;     // 0-100
  resetAt?: number;        // Unix timestamp (ms)
};

type ProviderUsageSnapshot = {
  provider: UsageProviderId;
  displayName: string;
  windows: UsageWindow[];
  plan?: string;
  error?: string;
};
```

#### Layer 2: Auth Resolution（server パッケージ）

```
packages/server/src/llm-auth/
  types.ts                 # LLMCredential, LLMCredentialStore
  env-credential-resolver.ts  # 環境変数からの解決
  credential-resolver.ts   # 多層解決チェーン
```

解決チェーン:
1. 環境変数 (SYMPHONY_OPENAI_API_KEY, etc.)
2. Config ファイル (providers[].apiKey)
3. 将来: Auth Profile Store (~/.symphony/auth-profiles.json)

#### Layer 3: Usage Fetchers（server パッケージ）

```
packages/server/src/llm-usage/
  usage-fetcher.ts             # ProviderUsageFetcher interface
  openai-codex-usage-fetcher.ts # ChatGPT サブスク usage
  anthropic-usage-fetcher.ts   # Anthropic usage
  usage-monitor.ts             # ポーリングサービス
```

ChatGPT Subscription Usage（OpenClaw パターン）:
- Endpoint: `https://chatgpt.com/backend-api/wham/usage`
- Headers: `Authorization: Bearer ${oauthToken}`, `ChatGPT-Account-Id: ${accountId}`
- Response: `rate_limit.primary_window` (3h), `secondary_window` (24h/weekly)

#### Layer 4: Integration（既存コードのリファクタ）

- `config-loader.ts` に providers 設定追加
- `codex-runner.ts` の MockOpenAIClient → 実クライアントに修正
- `index.ts` で Provider Registry + Usage Monitor を配線
- Usage データを WebSocket 経由で UI に配信

### 実装ステップ

- [ ] Step 1: 型定義（shared — llm-provider.ts, llm-usage.ts）
- [ ] Step 2: 認証解決（server — llm-auth/）
- [ ] Step 3: Usage Fetcher（server — llm-usage/）
- [ ] Step 4: 統合（config-loader, codex-runner, index.ts）
- [ ] Step 5: TDD + Tidy

### 環境変数（追加）

```bash
# Provider API Keys（統一命名）
SYMPHONY_OPENAI_API_KEY=sk-...
SYMPHONY_ANTHROPIC_API_KEY=sk-ant-...

# ChatGPT Subscription（OAuth）
SYMPHONY_CHATGPT_OAUTH_TOKEN=...
SYMPHONY_CHATGPT_ACCOUNT_ID=...

# Usage Monitor
SYMPHONY_USAGE_POLL_INTERVAL_MS=300000  # 5分
```

### 既存環境変数との互換

| 既存 | 新規 | 関係 |
|------|------|------|
| SYMPHONY_CODEX_API_KEY | SYMPHONY_OPENAI_API_KEY | fallback 互換 |
| SYMPHONY_TRIAGE_API_KEY | SYMPHONY_OPENAI_API_KEY | 統合可能 |
| SYMPHONY_CODEX_MODEL | providers[].models[].id | config で管理 |
| SYMPHONY_CODEX_BASE_URL | providers[].baseUrl | config で管理 |
