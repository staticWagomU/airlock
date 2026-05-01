# Control Plane UI 設計書 — Profile / Connector 認証 / Provider 切替

Status: Draft v1
Date: 2026-04-06
Related:
- [アンビエントエージェント運用仕様書](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/ambient-agent-runtime-spec.md) §16
- [リファクタ方針表](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/refactor-policy-table.md)
- [ペルソナ・デザイン方針](/Users/wagomu/dev/github.com/staticWagomU/symphony-github/persona.md)

---

## 1. 概要

本書は TODO.md §10 で UX 改善として defer 済みの3項目について、将来実装する場合のサーバー側ストア・API・UI の設計を定義する。

| 項目 | spec 分類 | 概要 |
|---|---|---|
| Connector 認証フロー UI | B (UX 改善) | 環境変数に頼らず UI からクレデンシャルを設定する |
| Profile 切替 UI | B (UX 改善) | boundary 内の複数 ClawProfile を切り替える |
| Provider / Model 切替 UI | B (UX 改善) | ExecutionProfile の runner / model を UI から変更する |

### 1.1 設計判断の要約

| 論点 | 判断 |
|---|---|
| 認証方式 | トークン貼り付け（OAuth は将来拡張） |
| クレデンシャル保存先 | SQLite (`~/.symphony/symphony.db`) |
| CredentialScope 接続 | `accountId + boundary` で引ける最小限の store。CredentialScope は resolver interface のみ用意 |
| 認証 UI 粒度 | コネクタ種別ごとのフォーム (Google, Slack, LINE WORKS) |
| Profile 保存先 | SQLite |
| Profile 切替 UX | ヘッダーの boundary セレクタ横にドロップダウン |
| デフォルト Profile | 前回選択していた profileId を永続化 (`lastSelectedProfileId`) |
| Provider/Model 編集対象 | `runnerAdapter` + `defaultModelRef` を先行。sandbox/approval は後回し |
| Provider/Model 保存先 | SQLite |
| Provider/Model 反映 | 次のタスク dispatch から適用。実行中タスクには影響しない |

---

## 2. データモデル

### 2.1 CredentialEntry (新規)

クレデンシャルの永続化単位。`ConnectorCredentials` の永続化版。

```typescript
// packages/shared/src/credential-entry.ts

type CredentialEntry = {
  /** 一意識別子。例: "work-google", "private-slack" */
  accountId: string;
  /** 所属 boundary */
  boundary: Boundary;
  /** コネクタ種別 */
  connectorKind: ConnectorKind;
  /** 種別ごとの設定値（JSON blob） */
  fields: GoogleCredentialFields | SlackCredentialFields | LineWorksCredentialFields;
  /** 設定元 */
  source: "env" | "user" | "imported";
  /** 接続確認ステータス */
  status: "untested" | "valid" | "invalid" | "expired";
  /** 最終確認日時 */
  lastTestedAt?: string;
  createdAt: string;
  updatedAt: string;
};
```

種別ごとのフィールド定義:

```typescript
type GoogleCredentialFields = {
  kind: "google";
  clientId: string;
  clientSecret: string;
  refreshToken: string;
};

type SlackCredentialFields = {
  kind: "slack";
  botToken: string;
};

type LineWorksCredentialFields = {
  kind: "line_works";
  clientId: string;
  clientSecret: string;
  serviceAccountId: string;
  privateKey: string;
};
```

### 2.2 ProfilePreference (新規)

ユーザーの UI 選択状態を永続化する。

```typescript
// packages/shared/src/profile-preference.ts

type ProfilePreference = {
  /** boundary ごとの最後に選択した profileId */
  lastSelectedProfileIds: Record<Boundary, string | null>;
  updatedAt: string;
};
```

### 2.3 既存型の利用

以下の既存スキーマはそのまま使用する。新しい型は作らない。

| 型 | パッケージ | 用途 |
|---|---|---|
| `ClawProfile` | shared | Profile の CRUD 対象 |
| `ExecutionProfile` | shared | Provider/Model の編集対象 |
| `CredentialScope` | shared | 将来の resolver chain 用。今回は interface のみ |
| `ConnectorBinding` | shared | 将来の binding ベースアクセス制御用。今回は参照のみ |

---

## 3. ストア設計

### 3.1 CredentialStore

```typescript
// packages/server/src/credential-store.ts

interface CredentialStore {
  /** 一覧取得（boundary フィルタ） */
  list(boundary?: Boundary): CredentialEntry[];

  /** accountId で取得 */
  get(accountId: string): CredentialEntry | undefined;

  /** 挿入または更新 */
  upsert(entry: CredentialEntry): void;

  /** 削除 */
  delete(accountId: string): void;

  /** ステータス更新（接続テスト結果の反映） */
  updateStatus(accountId: string, status: CredentialEntry["status"]): void;
}
```

実装: `SqliteCredentialStore`

- テーブル: `credentials`
- `fields` カラムは JSON text で保存
- secret 値は平文保存（初期実装）。将来の暗号化は `preferredStorage` フィールドで分岐する拡張点を残す
- env var から読んだクレデンシャルは `source: "env"` として読み取り専用扱い

### 3.2 ProfileStore

```typescript
// packages/server/src/profile-store.ts

interface ProfileStore {
  /** ClawProfile 一覧取得（boundary フィルタ） */
  listProfiles(boundary?: Boundary): ClawProfile[];

  /** ClawProfile 取得 */
  getProfile(profileId: string): ClawProfile | undefined;

  /** ClawProfile 挿入/更新 */
  upsertProfile(profile: ClawProfile): void;

  /** ExecutionProfile 一覧取得 */
  listExecutionProfiles(): ExecutionProfile[];

  /** ExecutionProfile 取得 */
  getExecutionProfile(profileId: string): ExecutionProfile | undefined;

  /** ExecutionProfile 挿入/更新 */
  upsertExecutionProfile(profile: ExecutionProfile): void;

  /** ユーザー選択状態の取得 */
  getPreference(): ProfilePreference;

  /** ユーザー選択状態の保存 */
  savePreference(pref: ProfilePreference): void;
}
```

実装: `SqliteProfileStore`

- テーブル: `claw_profiles`, `execution_profiles`, `profile_preferences`
- 起動時に env var / config から seed 値をロードし、DB に存在しなければ insert
- DB の値が env 由来のものより優先される（ユーザーが UI で変更した値を尊重）

### 3.3 既存ストアの変更

| ストア | 変更内容 |
|---|---|
| `EnvConnectorCredentialStore` | `CredentialStore` も参照する chain 型に拡張。DB → env の fallback 順 |
| `config-loader.ts` | `SYMPHONY_PROFILES` env var 追加（ClawProfile[] の JSON） |

---

## 4. API エンドポイント

### 4.1 Credentials API

```
GET    /api/v1/credentials
       → CredentialEntry[]（fields の secret 値はマスク）
       query: ?boundary=work

POST   /api/v1/credentials
       → CredentialEntry（upsert）
       body: { accountId, boundary, connectorKind, fields }

DELETE /api/v1/credentials/:accountId
       → 204 No Content

POST   /api/v1/credentials/:accountId/test
       → { status: "valid" | "invalid", message?: string }
       指定コネクタの接続テストを実行し、ステータスを更新
```

マスク仕様:
- `clientSecret`, `refreshToken`, `botToken`, `privateKey` → 先頭4文字 + `****`
- `clientId`, `serviceAccountId` → マスクしない（識別用）

### 4.2 Profiles API

```
GET    /api/v1/profiles
       → { profiles: ClawProfile[], preference: ProfilePreference }
       query: ?boundary=work

POST   /api/v1/profiles
       → ClawProfile（upsert）
       body: ClawProfile

POST   /api/v1/profiles/select
       → ProfilePreference
       body: { boundary, profileId }
       選択状態を永続化し、更新後の preference を返す

GET    /api/v1/execution-profiles
       → ExecutionProfile[]

PUT    /api/v1/execution-profiles/:profileId
       → ExecutionProfile
       body: { runnerAdapter?, defaultModelRef? }
       部分更新。指定フィールドのみ上書き
```

### 4.3 Control Plane Snapshot 拡張

既存の `GET /api/v1/ambient/control-plane` を拡張し、以下を追加:

```typescript
// AmbientControlPlaneSnapshot に追加
{
  // 既存フィールド...
  selectedProfile: ClawProfile | null;       // ← preference から解決
  availableProfiles: ClawProfile[];          // ← boundary フィルタ済み
  executionProfiles: ExecutionProfile[];     // ← 全件
  credentialStatuses: CredentialStatusSummary[];  // ← 新規追加
}

type CredentialStatusSummary = {
  accountId: string;
  connectorKind: ConnectorKind;
  boundary: Boundary;
  status: "untested" | "valid" | "invalid" | "expired";
  source: "env" | "user" | "imported";
};
```

`selectedProfile` と `availableProfiles` のフィールドは既存だが未使用。今回から実際に値を入れる。

---

## 5. UI 設計

### 5.1 画面構成

```
┌─────────────────────────────────────────────────────┐
│ ヘッダー                                              │
│  [Work ▼] [Profile: 仕事メイン ▼]     [⚙ 設定]       │
├─────────────────────────────────────────────────────┤
│                                                     │
│  (既存のダッシュボード / タスク一覧 / etc.)             │
│                                                     │
├─────────────────────────────────────────────────────┤
│ 設定画面 (新規タブ)                                    │
│                                                     │
│  ┌── コネクタ認証 ────────────────────┐              │
│  │ Gmail (work)        ● 接続済み     │              │
│  │ Slack (work)        ○ 未設定       │              │
│  │ Calendar (work)     ● 接続済み     │              │
│  │ LINE WORKS (work)   ○ 未設定       │              │
│  │                                   │              │
│  │ [+ 認証を追加]                      │              │
│  └───────────────────────────────────┘              │
│                                                     │
│  ┌── 実行設定 ────────────────────────┐              │
│  │ Runner:  [Claude Code ▼]          │              │
│  │ Model:   [anthropic/claude-... ▼]  │              │
│  │                                   │              │
│  │ ステータス: 前回実行成功              │              │
│  └───────────────────────────────────┘              │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 5.2 Profile セレクタ (ヘッダー)

位置: boundary ドロップダウンの右隣

```
動作:
  1. boundary 変更 → availableProfiles を絞り込み → lastSelectedProfileId で復元
  2. profile 変更 → POST /api/v1/profiles/select → snapshot 再取得
  3. 該当 boundary に profile が1つしかない → セレクタ非表示（ノイズ削減）
```

デザイン:
- アウトラインボタン (persona.md 準拠)
- 角丸 8px、ボーダー #E5E7EB
- ホバーで #F9FAFB 背景
- ドロップダウンは白カード + 影 (nani.now 参考)

### 5.3 Connector 認証フォーム

設定画面内のカードとして表示。コネクタ種別ごとに異なるフォーム。

#### Google (Gmail / Calendar)

```
┌─ Google 認証 ─────────────────────────────┐
│                                           │
│  アカウント: work-google                    │
│  境界:      Work                           │
│                                           │
│  Client ID                                │
│  ┌─────────────────────────────────────┐  │
│  │ 1234567890.apps.googleusercontent...│  │
│  └─────────────────────────────────────┘  │
│                                           │
│  Client Secret                            │
│  ┌─────────────────────────────────────┐  │
│  │ ••••••••••••••••                    │  │
│  └─────────────────────────────────────┘  │
│                                           │
│  Refresh Token                            │
│  ┌─────────────────────────────────────┐  │
│  │ ••••••••••••••••                    │  │
│  └─────────────────────────────────────┘  │
│                                           │
│  ステータス: ● 接続済み (2026-04-06 10:30) │
│                                           │
│  [接続テスト]              [保存]          │
│                                           │
└───────────────────────────────────────────┘
```

#### Slack

```
フィールド:
  - Bot Token (1つ)
```

#### LINE WORKS

```
フィールド:
  - Client ID
  - Client Secret
  - Service Account ID
  - Private Key (textarea)
```

共通動作:
1. 「保存」→ `POST /api/v1/credentials` → upsert
2. 「接続テスト」→ `POST /api/v1/credentials/:accountId/test` → ステータス表示更新
3. env 由来のエントリは編集不可（`source: "env"` の場合、フォームを disabled にする）
4. ステータスバッジ: `valid` = ミントグリーン ●、`invalid` = レッド ●、`untested` = グレー ○、`expired` = オレンジ ●

### 5.4 ExecutionProfile 編集フォーム

設定画面内。選択中の profile に紐づく ExecutionProfile を編集。

```
┌─ 実行設定 ──────────────────────────────────┐
│                                             │
│  このプロファイル: 仕事メイン                   │
│                                             │
│  Runner                                     │
│  ┌────────────────────────────┐             │
│  │ Claude Code            ▼  │             │
│  └────────────────────────────┘             │
│  選択肢: Mock / Claude Code / Codex          │
│                                             │
│  Model                                      │
│  ┌────────────────────────────┐             │
│  │ anthropic/claude-sonnet ▼  │             │
│  └────────────────────────────┘             │
│  選択肢: provider/model 形式                  │
│                                             │
│  [保存]                                      │
│                                             │
│  変更は次のタスク割当から適用されます             │
│                                             │
└─────────────────────────────────────────────┘
```

Model ドロップダウンの選択肢 (ハードコード初期値):

```
anthropic/claude-sonnet-4-6
anthropic/claude-opus-4-6
anthropic/claude-haiku-4-5
openai/gpt-4o
openai/gpt-4o-mini
openai/o3
openai/codex-mini
```

runner 変更時に model 選択肢をフィルタ:
- `claude-code` → anthropic/* を推奨
- `codex` → openai/* を推奨
- `mock` → model 選択不要（非表示）

---

## 6. 実装フェーズ

### Phase A: Store + API 基盤

**対象**: 3項目共通の永続化層

```
packages/shared/src/
  ├── credential-entry.ts       (型定義 + zod schema)
  └── profile-preference.ts     (型定義 + zod schema)

packages/server/src/
  ├── credential-store.ts       (interface + SqliteCredentialStore)
  ├── profile-store.ts          (interface + SqliteProfileStore)
  └── api.ts                    (エンドポイント追加)

packages/shared/src/
  └── index.ts                  (re-export 追加)
```

テスト:
- `credential-store.test.ts` — CRUD + boundary フィルタ + ステータス更新
- `profile-store.test.ts` — ClawProfile CRUD + ExecutionProfile CRUD + preference 永続化
- `credentials-api.test.ts` — マスク検証 + 接続テスト mock
- `profiles-api.test.ts` — 一覧 + 選択 + execution-profile 部分更新

### Phase B: Profile 切替 UI

**対象**: ヘッダーの profile セレクタ + snapshot 連携

```
packages/ui/src/
  └── ProfileSelector.tsx       (ドロップダウンコンポーネント)

packages/web-app/src/
  ├── store.ts                  (selectedProfileId + availableProfiles 追加)
  ├── api-client.ts             (fetchProfiles, selectProfile 追加)
  └── App.tsx                   (ヘッダーに ProfileSelector 配置)

packages/server/src/
  └── api.ts                    (snapshot に profile 解決を組み込み)
```

### Phase C: Provider / Model 切替 UI

**対象**: ExecutionProfile 編集フォーム

```
packages/ui/src/
  └── ExecutionProfileEditor.tsx (runner + model 編集フォーム)

packages/web-app/src/
  ├── api-client.ts             (updateExecutionProfile 追加)
  └── App.tsx                   (設定画面に配置)
```

### Phase D: Connector 認証フロー UI

**対象**: 種別ごとの credential フォーム + 接続テスト

```
packages/ui/src/
  ├── CredentialForm.tsx         (種別ごとのフォーム)
  └── ConnectorStatusList.tsx    (接続状態一覧)

packages/web-app/src/
  ├── store.ts                  (credentialStatuses 追加)
  ├── api-client.ts             (credential CRUD + test 追加)
  └── App.tsx                   (設定画面に配置)

packages/server/src/
  └── connector-auth.ts         (CredentialStore chain 統合)
```

---

## 7. 既存コードへの影響

### 7.1 Orchestrator

`resolveAgentRunnerForTask()` の profile 解決元を変更:

```
現在: config.executionProfiles (env var 由来の固定配列)
変更: profileStore.listExecutionProfiles() (SQLite 由来)
```

変更は Phase A で行う。env var からのシード → DB 保存 → DB 参照のパイプラインを確立する。

### 7.2 ConnectorCredentialStore

`EnvConnectorCredentialStore` の `get()` メソッドを chain 化:

```
解決順序:
  1. SqliteCredentialStore.get(accountId) — ユーザーが UI で設定した値
  2. EnvConnectorCredentialStore.get(accountId) — 環境変数から読んだ値

UI で設定した値が優先される。env var はフォールバック。
```

### 7.3 createServer

`createServer()` の依存に `CredentialStore` と `ProfileStore` を追加:

```typescript
// 既存
createServer({ ambientStore, connectorConfigStore, auditLogStore, ... })
// 追加
createServer({ ..., credentialStore, profileStore })
```

### 7.4 snapshot builder

`buildAmbientControlPlaneSnapshot()` に以下を追加:

```typescript
// 既存のオプショナルフィールドを実際に埋める
selectedProfile: profileStore.getPreference()
  → lastSelectedProfileIds[boundary] で ClawProfile を解決
availableProfiles: profileStore.listProfiles(boundary)
executionProfiles: profileStore.listExecutionProfiles()

// 新規追加
credentialStatuses: credentialStore.list(boundary)
  → fields を除外し status + source のみ返す
```

---

## 8. セキュリティ考慮事項

### 8.1 クレデンシャルの保護

| 層 | 対策 |
|---|---|
| API レスポンス | secret フィールドをマスク (`****`) |
| SQLite 保存 | 初期実装は平文。将来 `preferredStorage: "keychain"` で OS keychain に移行可能 |
| WebSocket | credential 情報は WebSocket で配信しない。REST のみ |
| env var フォールバック | env 由来の credential は UI から削除・編集不可 |

### 8.2 CORS / 認証

現時点ではローカル実行前提（Electron / localhost）のため、追加認証は不要。
リモートアクセスを許可する場合は別途検討する。

---

## 9. 将来の拡張点

本設計で意図的に後回しにしたもの。

| 項目 | 後回しの理由 | 拡張方法 |
|---|---|---|
| OAuth ブラウザフロー | Electron 依存、Web では困難 | `CredentialStore` に `oauth_state` テーブル追加 |
| CredentialScope chain resolver | 現段階では accountId + boundary で十分 | `CredentialScopeResolver` interface を実装し、store を wrap |
| ConnectorBinding CRUD | profile → connector の紐付けは静的で足りる | `ProfileStore` に binding CRUD 追加 |
| ExecutionProfile の全フィールド編集 | runner/model が主需要 | フォームにタブ追加 (sandbox, approval, permissions) |
| クレデンシャル暗号化 | ローカル SQLite で初期は十分 | `SqliteCredentialStore` で encrypt/decrypt layer 追加 |
| Profile の CRUD UI | config / env からの静的ロードで初期は十分 | 設定画面に profile 作成/削除フォーム追加 |
