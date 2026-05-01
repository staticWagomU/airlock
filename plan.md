# Airlock 実装計画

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

## 完了済み: Mobile Autonomous Work

スマホ起点で粗い指示を出し、外部 executor で継続実行できる Airlock Local Control Plane を作る。詳細は [RESEARCH.md](./RESEARCH.md) と [design-mobile-autonomous-work.md](./design-mobile-autonomous-work.md) 参照。

このストリームは、進行中だった LLM Provider Abstraction より優先して実施した。理由：mobile autonomous は中核ユースケース（外出先からの自律実行）に直結し、executor / progress sink 設計を先に固める必要があったため。

### 目標

1. **Control plane 化** — Airlock を control plane として確立し、tmux / exe.dev / SSH PC / Sprites.dev は executor として周辺化する
2. **スマホ入力面** — GitHub Issue / Obsidian Inbox / Web UI から task を受け取れる
3. **自律復旧** — heartbeat / stall / resume / blocked の運用を Airlock 側で完結させる
4. **Harness レーン分離** — Airlock 自体の改善タスクを通常タスクから区別し、自動 merge を禁止する

### 設計の核（design §3 から）

- Airlock が判断・状態・文脈・承認境界を持つ
- 各 executor は「task packet を実行して結果を返す」だけに寄せる
- Obsidian は正本ではなく projection（人間が読む作業台帳）

### 現状からの差分（RESEARCH §3.2 抜粋、2026-05-02 更新）

- `Run` model（11 状態）/ `Executor` interface / `ProgressSink` 抽象は Step 1 で実装済み
- `ObsidianProgressSink` MVP は Step 2 で実装済み
- `RunStore` / `ProgressEventStore` / `ProgressFanout` は Step 1.1〜1.3 相当として実装済み
- 起動時 replay / projection rebuild は実装済み
- SSH / exe.dev / Sprites executor は実装済み。LocalTmuxExecutor は MVP スコープ外として保留
- GitHub Issue の `agent:ready` label 駆動 intake は実装済み
- Stall detection / resume prompt 合成 / resume API は実装済み
- Harness レーンは intake 正規化、policy enforcement、audit、UI/Obsidian 表示まで実装済み

### 実装ステップ（design §11 ベース、依存順）

各ステップに `[依存]` `[難所]` `[受け入れ条件]` を付ける。

#### Step 1: Domain model 追加（packages/shared） ✅ 完了 (2026-05-01)

詳細は [tasks/mobile-autonomous-step1.md](./tasks/mobile-autonomous-step1.md) を参照。
全 6 サブタスク (1.1〜1.6) を 10 commits で完了、shared package 604/604 tests green。

- 追加: `Task` の `kind`（coding / harness 等）、`Run`（11 状態）、`Executor` interface、`ProgressSink` interface
- [依存] なし（最初に着手できる）
- [難所] 既存 `task-state.ts` / `worker-protocol.ts` / `executor-result.ts` との二重表現回避。spec §16 抽象化方針との整合
- [受け入れ条件] 型定義に対する vitest が通る。既存 `worker-task-executor.ts` を新 `Executor` interface に適合させる移行 PoC が型レベルで成立する

#### Step 2: ObsidianProgressSink ✅ 完了 (2026-05-01)

詳細は [tasks/mobile-autonomous-step2.md](./tasks/mobile-autonomous-step2.md) を参照。
MVP として Run note 生成・更新、front matter / section 更新、same-run queue、debounce batch、atomic write、path safety、status 巻き戻り防止を実装済み。

- 追加: `Agent/Runs/run_*.md` の生成・更新 IO、front matter / section の差分書き換え
- [依存] Step 1
- [難所] vault 競合回避の debounce / batch、人間の手編集との衝突回避（元 task 本文を破壊しない）
- [受け入れ条件] Run note を起こし、`# Plan` / `# Progress` / `# Validation` / `# Artifacts` / `# Blockers` を冪等に更新できる

#### Step 2.5: Run Store / Progress Pipeline ✅ 部分完了 (2026-05-01)

- 追加: `RunStore` / `ProgressEventStore` interface、SQLite 実装、`ProgressFanout`、`ProgressEventStoreSink`
- [依存] Step 1, Step 2
- [後続検証] 実 vault smoke と長期運用時の projection rebuild 監視
- [受け入れ条件] run を境界 namespace ごとに create/update/get/list でき、progress event を append-only に保存し、Obsidian projection と内部履歴へ fanout できる

#### Step 3: SshPcExecutor ✅ 完了

- 追加: SSH 接続、workspace 準備、`codex exec` / `codex app-server` 起動、log tail、heartbeat 送出
- [依存] Step 1
- [難所] command injection 対策（issue 由来文字列を shell に展開しない）、workspace path を run id から決定、SSH host ごとの同時実行上限
- [受け入れ条件] ローカル MacBook を SSH 先として手動 e2e で `start → logs → stop` が通る。安全境界テスト（不正な branch 名・path を弾く）が通る
- [Step 1.6 spike 結果 (2026-05-01)] 既存 worker-task-executor を「薄い wrapper」で Executor 化するのは不可能。6 個の構造的 gap (push/pull, leaseToken/runId, resume 概念欠如, log cursor なし, 1:N 関係, request shape 差) があり、adapter 層は state (run registry / log buffer / resume 戦略) を持つ必要がある。**方針**: Step 3 (SshPcExecutor) は新 Executor interface を natively 実装する。worker-task-executor の Executor 化は別ストリーム (LocalProcessExecutor 化) として後送りする

#### Step 4: GitHub Issue Intake（label 駆動） ✅ 完了

- 追加: `agent:ready` polling、untrusted body sanitization、label → executor kind / boundary / approval マッピング
- [依存] Step 1
- [難所] Issue 本文は untrusted。`prompt-builder.ts` の現状サニタイズ確認と強化
- [受け入れ条件] `agent:ready` 付き Issue が task として queue に乗る。`agent:high-risk` は自動実行をブロックする

#### Step 5: Stall Detection / Resume Prompt ✅ 完了

- 追加: heartbeat 監視、4 種類の stall 条件、resume prompt 合成器、3-strike → blocked
- [依存] Step 1, Step 2, Step 3
- [難所] resume prompt の入力（task packet + run note + git status + diff + log tail + 検証 + 停止理由）の合成、無限再試行回避
- [受け入れ条件] SSH executor 上で意図的に stall を作り、resume と blocked 移行が確認できる

#### Step 6: スマホ向け Web UI ✅ 完了

- 追加: 新規投入 / 一覧 / 停止 / 再開 / executor 変更 / リンク表示 / blocker 確認
- [依存] Step 1, Step 4, Step 5
- [難所] 公開方式（LAN/VPN 限定 vs 認証付き tunnel）の決定、スマホ最適化（design §5.3）
- [受け入れ条件] スマホブラウザで上記 6 機能が完結する

#### Step 7-pre: exe.dev 操作面 spike（半日） ✅ 完了

- 追加: exe.dev のドキュメント / 実機を触り、API / CLI / SSH の利用可否、認証・並列実行・log tail 対応を表にまとめる
- [依存] なし（並行可）
- [難所] 一次情報の確認。提供されていない経路で計画を組まない
- [受け入れ条件] Step 7 着手時に「どの操作面を選ぶか」が根拠付きで決まっている。優先度原則：API ≥ SSH（SshPcExecutor 再利用可）> CLI

#### Step 7: ExeDevExecutor ✅ 完了

- 追加: exe.dev adapter（Step 7-pre の決定に従う）、認証情報・課金・同時実行数の監視
- [依存] Step 1, Step 5（resume が exe.dev でも効くこと）, Step 7-pre
- [難所] Work boundary には MVP では送らない
- [受け入れ条件] Private boundary タスクを exe.dev で実行できる。Work boundary 送信は policy で拒否される

#### Step 8: Harness レーン ✅ 完了

- 追加: `kind: harness` の判別、自動 merge 禁止、`needs_review` 強制、smoke test / rollback note の Obsidian 反映
- [依存] Step 1, Step 2, Step 4
- [難所] 監査ログ（spec §6.4）に harness フラグを残す。進行中 run を壊す変更は次回起動から反映する条件分岐
- [受け入れ条件] `agent:harness` Issue が PR まで進めても auto-merge されない。`needs_review` 状態が UI / Obsidian で識別できる

#### Step 9: SpritesExecutor ✅ 完了

- 追加: Sprites.dev adapter、capability 宣言、課金監視、checkpoint/restore 連携
- [依存] Step 1, Step 5
- [難所] capability mismatch（macOS 実機依存タスクは送らない）の物理強制
- [受け入れ条件] Linux 完結タスクを Sprites で実行できる。macOS 依存タスクは router で弾かれる

### MVP のスコープ境界（やらないこと）

- exe.dev / Sprites を Work boundary に解放しない（secret 越境境界が未確定のため、design §12 解消後に再検討）
- LocalTmuxExecutor は MVP に含めない（既存 scripts 移行需要が低いと仮定。要なら Step 9 後に追加）
- スマホ Web UI を公開インターネットに直接出さない（最低 LAN/VPN 限定で開始）
- Obsidian vault を Git repo として扱う方針は MVP では選ばない（local file sync 前提で開始）

### 決定事項（2026-05-01、2026-05-02 更新）

| # | 決定 | 理由要約 |
|---|---|---|
| 1 | `Run` model を shared に**新設**。`task-state.ts` は無傷で残す | TaskState はタスクライフサイクル（triage/decision 含む）、Run は 1 回の実行試行。`stalled`/`recovering`/`idle` は run 単位でしか意味を持たない。62 箇所の既存 TaskState 利用を壊さない |
| 2 | `ProgressSink` **interface は定義、実装は Obsidian のみ MVP** | 設計 §12 で GitHub Issue progress sink が予告済み。interface 定義コストは小さく、後の二重リファクタを防ぐ minimum-viable abstraction |
| 3 | `Task.kind` field を**正本**、label / front matter は alias | Obsidian Inbox 経由のタスクには label がない。canonical な field 1 本に集約する |
| 4 | exe.dev 操作面は spike 後に **SSH 採用** | 公開 REST API は採用せず、`ssh exe.dev ...` と VM 上 SSH process model を正本にした |

### 受け入れ全体（このストリーム完了の定義）

1. スマホから GitHub Issue / Obsidian Inbox / Web UI のいずれかでタスク投入できる
2. SSH PC / exe.dev のどちらかで自律実行が継続する
3. stall した run が自動 resume、または明示的に blocked になる
4. Obsidian Run note に進捗が残る
5. Harness タスクは自動 merge されず、必ず人間レビューを経る

---

## 別ストリーム候補: LLM Provider Abstraction + 認証管理 + Usage 監視

> Mobile Autonomous Work とは別の設計候補。Airlock を control plane として確立してから provider 抽象を扱うほうが、provider × executor × boundary の責務分離が明確になるため。

2026-05-01 現状:

- shared provider / usage 型、server `llm-auth`、usage fetcher、UsageMonitor、WebSocket `usage-summary` 配線は実装済み。
- `CodexRunner` は `OpenAIClient` DI に対応し、`agent-runner-factory.ts` が credential 解決後に `RealOpenAIClient` / `MockOpenAIClient` を選ぶ。
- Triage はまだ `AIRLOCK_TRIAGE_*` 経路を持ち、shared `CredentialResolver` へ完全統一されていない。
- dedicated usage UI e2e は将来検証。provider registry の編集 UI は credential resolver 統一後に再検討する。
- 詳細棚卸し: `tasks/tasks/mobile-autonomous/llm-provider-abstraction-audit.md`

OpenClaw のパターンを参考に、Airlock に統一的な LLM プロバイダ層を導入する。

### 目標

1. **プロバイダ抽象化** — OpenAI / Anthropic / ChatGPT サブスク等を統一インターフェースで扱う
2. **認証管理** — 環境変数 → Config → Auth Profile の多層解決チェーン
3. **Usage 監視** — サブスクの残り枠をリアルタイム監視しタスクディスパッチに反映

### 現状の設計候補
- Triage と Codex で credential 解決経路がまだ完全には統一されていない
- プロバイダ追加に新 Runner クラス作成が必要
- Usage Monitor の dedicated UI / browser e2e は別ストリームで扱う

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
1. 環境変数 (AIRLOCK_OPENAI_API_KEY, etc.)
2. Config ファイル (providers[].apiKey)
3. 将来: Auth Profile Store (~/.airlock/auth-profiles.json)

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

- [x] Step 1: 型定義（shared — llm-provider.ts, llm-usage.ts）
- [x] Step 2: 認証解決（server — llm-auth/）
- [x] Step 3: Usage Fetcher（server — llm-usage/）
- [x] Step 4: 統合棚卸し（config-loader, codex-runner, index.ts, usage UI）
  実装済み: config-loader の provider / execution profile 読み込み、CodexRunner の OpenAIClient DI、
  index.ts の UsageMonitor 配線、usage-summary WebSocket、UsageSummaryPanel。
  Triage credential resolver の完全統一と provider/model 編集 UI は mobile autonomous の現 TODO から外し、
  credential resolver / provider registry の設計が固まった後の UX 改善として扱う。
- [x] Step 5: TDD + Tidy
  型・resolver・usage・UI のテストは既存スイートに追加済み。残る dedicated browser e2e は将来検証として扱う。

### 環境変数（追加）

```bash
# Provider API Keys（統一命名）
AIRLOCK_OPENAI_API_KEY=sk-...
AIRLOCK_ANTHROPIC_API_KEY=sk-ant-...

# ChatGPT Subscription（OAuth）
AIRLOCK_CHATGPT_OAUTH_TOKEN=...
AIRLOCK_CHATGPT_ACCOUNT_ID=...

# Usage Monitor
AIRLOCK_USAGE_POLL_INTERVAL_MS=300000  # 5分
```

### 既存環境変数との互換

| 既存 | 新規 | 関係 |
|------|------|------|
| AIRLOCK_CODEX_API_KEY | AIRLOCK_OPENAI_API_KEY | fallback 互換 |
| AIRLOCK_TRIAGE_API_KEY | AIRLOCK_OPENAI_API_KEY | 統合可能 |
| AIRLOCK_CODEX_MODEL | providers[].models[].id | config で管理 |
| AIRLOCK_CODEX_BASE_URL | providers[].baseUrl | config で管理 |
