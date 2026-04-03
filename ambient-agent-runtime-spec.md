# アンビエントエージェント運用仕様書

Status: Draft v2
Date: 2026-04-03
Audience: Product / Architecture / Implementation

---

## 1. 目的

本書は、仕事と私用の両方を扱う単一ユーザー向けアンビエントエージェントの運用モデルを定義する。

目標は、何でも自律的に実行する万能AIを作ることではない。目標は、関連情報を継続的に観測し、タスクに必要な文脈を補完し、下書きやコーディング作業を準備し、安全な範囲で実行委譲するシステムを作ることである。

本書では、これまでの議論を以下の観点で仕様として固定する。

- 運用境界
- 権限と承認ルール
- ローカルとリモートの責務分担
- タスクと記憶のデータモデル
- 文脈クルーとコーディング実行系の契約

---

## 2. プロダクト仮説

### 2.1 中核価値

本システムの主要な価値は以下である。

1. 既存または新規タスクにとって重要な情報を検知する
2. ユーザーの元のタスク表現を壊さずに必要な文脈を付与する
3. 調査、要約、文書作成、コーディング補助を自動化する
4. 社会的責任や対外的拘束力を持つ操作は人間の管理下に残す

このプロダクトは、「AIが勝手に何かを進めるもの」ではなく、「タスクが自然に整理され、次の一手が明確になるもの」として振る舞うべきである。

### 2.2 AIが得意な作業

本システムが主に価値を出す対象は以下である。

- コーディング
- 調査
- 要約
- 文書作成

### 2.3 非目標

本システムは以下を目的としない。

- 仕事文脈における外部コミュニケーションの自動送信
- 仕事と私用の記憶を単一の知識プールに統合すること
- 不可逆または対外的拘束力のある判断を無承認で実行すること
- ユーザーに重いタスク管理コストを要求すること

---

## 3. 設計原則

### 3.1 境界を先に定義する

設計上の中心課題は能力ではなく権限である。

システムは少なくとも以下を明示しなければならない。

- 何を観測できるか
- 何を永続化できるか
- 何を変更できるか
- 何を自動実行できるか
- 何が常に承認必須か

### 3.2 Text-first, Structured-backend

ユーザー体験は軽量でテキスト中心に保つべきである。`todo.txt`、`inbox.txt`、Markdown など低コストな入力を受け付けつつ、裏側ではより豊かな構造化状態を保持する。

### 3.3 元のタスク文面を保持する

システムは元のタスク内容を暗黙に書き換えてはならない。AI生成の情報は、元入力の置換ではなく、補足情報として別管理する。

### 3.4 実行基盤は共有してよいが文脈は共有しない

コーディング実行基盤は仕事と私用で共通化してよい。ただし、文脈、記憶、認証情報、行動ポリシー、ログは分離しなければならない。

### 3.5 安全側に倒れる

曖昧な分類を無理に確定してはならない。確信が持てない項目は、誤分類するより `Ambiguous` に退避させるべきである。

---

## 4. システム概要

### 4.1 論理アーキテクチャ

```text
Local Control Plane
  - Router
  - Work Crew
  - Private Crew
  - Ambiguous Desk
  - Shared Coding Executor Client

Remote Execution Plane
  - Shared Coding Executor Server
  - Remote Coding Workers
```

### 4.2 コンポーネント責務

#### Router

Router は薄いイベント分類器である。

責務:

- コネクタやタスク入力からイベントを受け取る
- 各イベントを `work`、`private`、`ambiguous` のいずれかに分類する
- 対応するローカルキューへ転送する

非責務:

- 長期記憶を持たない
- 実行権限を持たない
- 外部書き込みを行わない

#### Work Crew

Work Crew は仕事文脈の観測、補足、記憶、承認ポリシーを担う。

責務:

- 仕事用コネクタのみを利用する
- 仕事タスクを補足する
- 下書き、要約、調査メモを作る
- コーディング支援が必要かを判断する
- 境界付きの task packet を Shared Coding Executor に渡す

#### Private Crew

Private Crew は私用文脈に対して Work Crew と同様の役割を持つ。ただし、仕事側より広い行動ポリシーを持つ場合がある。

責務:

- 私用コネクタのみを利用する
- 私用タスクを補足する
- 下書き、リマインド、調査メモを作る
- 必要に応じて Shared Coding Executor を呼び出す

#### Ambiguous Desk

Ambiguous Desk は高機能な自律エージェントではなく、保留と確認のための領域である。

責務:

- 曖昧なイベントを保管する
- 人間確認を待つ、または確認を促す
- 危険な自動分類を防ぐ

非責務:

- 直接コーディングを依頼しない
- 長期記憶へ昇格させない
- 外部アクションを行わない

#### Shared Coding Executor

Shared Coding Executor は共有実行基盤であり、共有文脈管理者ではない。

責務:

- ローカルでのコーディングタスク実行
- リモートでのコーディングタスク実行
- 調査、実装、テスト、検証の実行
- 呼び出し元クルーへ構造化結果を返す

非責務:

- work/private のポリシーを持たない
- 境界横断の長期記憶を持たない
- メール、Slack、LINE WORKS へ直接アクセスしない

---

## 5. ローカルとリモートの役割分担

### 5.1 ハイブリッドにする理由

本システムは以下の両方を必要とする。

- 境界安全性を保ったローカル観測と文脈管理
- 重い、長時間のコーディング実行を担うリモート実行能力

したがって、ローカルとリモートを組み合わせたハイブリッド構成を採用する。

### 5.2 ローカル制御面

ローカルマシンは以下を担うべきである。

- 仕事/私用ツールの認証
- 境界分類
- 短期記憶と長期記憶の保持
- 人間確認UI
- 下書き生成
- 軽量なローカルコーディング支援

### 5.3 リモート実行面

サーバーは以下を担うべきである。

- コーディングジョブのスケジューリング
- リモート実行能力の提供
- 長時間の調査や実装
- テストと検証の実行

### 5.4 基本原則

リモート側に渡すのは、生のコミュニケーション履歴ではなく、最小化された task packet であるべきである。

---

## 6. 境界モデル

### 6.1 Work 境界

Work 境界は以下を含む。

- 仕事用メールアドレス
- 仕事用 Slack ワークスペース
- 仕事用カレンダー
- computer use による read-only アクセスが可能な仕事用 LINE WORKS

### 6.2 Private 境界

Private 境界は以下を含む。

- 複数を含む私用メールアドレス群
- 私用 Slack ワークスペース
- 私用カレンダー
- 私用のタスク入力ソース

### 6.3 Ambiguous 境界

以下のいずれかに該当する場合、その項目は `ambiguous` とする。

- ソースが不明である
- 内容が仕事と私用をまたぐ
- 分類器の確信度が十分でない
- 誤分類コストが高い

### 6.4 分離要件

少なくとも以下は境界ごとに分離しなければならない。

- コネクタ設定
- 認証情報とトークン
- 短期記憶
- 長期記憶
- 行動ポリシーと承認ルール
- 監査ログ
- ストレージ名前空間

共有コードは許容する。共有状態は許容しない。

---

## 7. 権限と承認マトリクス

### 7.1 ポリシーレベル

各アクションは以下のいずれかに分類する。

- `auto`: 自動実行可
- `review`: 準備までは可、実行は明示承認必須
- `forbidden`: 禁止

### 7.2 Work ポリシー

| Action | Policy | Notes |
|---|---|---|
| 仕事メールを読む | auto | Read-only |
| 仕事Slackを読む | auto | Read-only |
| 仕事カレンダーを読む | auto | Read-only と予定解釈 |
| 仕事LINE WORKSを読む | auto | computer use による read-only |
| 仕事タスクへの内部補足を書き込む | auto | ローカル内部状態のみ |
| 仕事メール返信案を作る | auto | 送信しない |
| 仕事Slack返信案を作る | auto | 送信しない |
| 返信に必要な調査や情報収集を行う | auto | 準備行為 |
| コーディング / 調査 / 要約 | auto | ローカルまたはリモートで実行 |
| 仕事カレンダーに書き込む | review または狭い auto | 個別ポリシーで許可した場合のみ |
| 仕事メールを送る | review | 人間トリガーの送信のみ |
| 仕事Slackを送る | review | 人間トリガーの送信のみ |
| 仕事LINE WORKSを送る | review | 人間トリガーの送信のみ |
| PRを作成する | review | 下書き準備は auto 可、作成は review |
| マージ / デプロイ / 公開 / 削除 / 課金 | forbidden が初期値 | 将来別途導入する |

### 7.3 Private ポリシー

Private 側は Work 側より広い権限を持ちうるが、少なくとも以下は強い制限対象として残す。

- 削除
- 支払い
- 公開投稿
- 不可逆な公開
- 無人での外部コミットメント

Private 側でも `auto / review / forbidden` の枠組みは維持する。

### 7.4 強制方法

これらの制約はプロンプト上の約束ではなく、ツール権限とコネクタ能力で物理的に強制されなければならない。

---

## 8. コネクタ能力モデル

### 8.1 コネクタ能力

各コネクタは以下の能力を明示宣言する。

- `read`
- `draft`
- `write`
- `send`

### 8.2 初期想定

| Connector | Work | Private |
|---|---|---|
| Email | read + draft | read + draft、必要に応じて将来拡張 |
| Slack | read + draft | read + draft、必要に応じて将来拡張 |
| Calendar | read、必要に応じて狭い write | read、必要に応じて広い write |
| LINE WORKS | read + draft のみ | 導入時に別途定義 |

### 8.3 LINE WORKS の制約

LINE WORKS の初期実装は以下に限定する。

- 会話内容の読み取り
- 関連事実の抽出
- 返信案作成

無人送信は許可しない。可能な限り送信ボタンなどの送信UIに触れない実装とする。

---

## 9. タスク入力と保存方針

### 9.1 ユーザー入力の考え方

ユーザーは引き続き軽量なテキスト中心のタスク入力を使えるべきである。

入力フロントとして許容するもの:

- `todo.txt`
- `inbox.txt`
- Markdown の箇条書き
- 1行タスク投入

### 9.2 保存判断

平文テキストを唯一の正本にしてはならない。

正しいモデルは以下である。

- 入力は text-first
- 保存は structured backend
- 必要に応じて Markdown sidecar を持つ

### 9.3 推奨保存レイヤー

#### 入力面

- 軽量なテキストファイルまたはノート

#### 正本

- SQLite

#### 人間可読の sidecar

- 点検、監査、エクスポート用のタスクMarkdown

### 9.4 平文だけでは足りない理由

平文だけでは以下を確実に扱えない。

- 補足フィールド
- 根拠リンク
- 承認状態
- ディスパッチ履歴
- 短期記憶参照
- 長期記憶参照
- 分類確信度

---

## 10. タスクデータモデル

### 10.1 Task エンティティ

各タスクは、元入力と機械管理の補足情報を分けて保持しなければならない。

```yaml
task:
  id: string
  boundary: work | private | ambiguous
  source:
    kind: todo_text | slack | email | calendar | line_works | manual
    source_id: string
    captured_at: datetime
  original:
    text: string
    title: string?
    raw_payload_ref: string?
  state:
    kind: new | enriched | awaiting_review | dispatched | completed | cancelled
    approval_status: auto | needs_review | forbidden
  enrichment:
    summary: string?
    goal: string?
    due_date_candidate: datetime?
    next_actions: string[]
    related_links: string[]
    reply_draft: string?
    research_memo: string?
    confidence: number
    generated_at: datetime?
  evidence:
    - source_kind: slack | email | calendar | line_works | todo_text
      source_ref: string
      excerpt: string?
      rationale: string
  memory_refs:
    short_term: string[]
    long_term: string[]
  dispatch:
    preferred_execution: local | remote | none
    local_job_id: string?
    remote_job_id: string?
  audit:
    created_at: datetime
    updated_at: datetime
```

### 10.2 Mutation Policy

元のタスク文面は、ユーザー明示編集を除き不変とする。

AIによる更新は以下に限る。

- enrichment フィールド
- evidence 参照
- システム状態遷移

既定の更新方式は、破壊的更新ではなく append-only または sidecar 型であるべきである。

---

## 11. 記憶モデル

### 11.1 二層記憶

本システムは以下を実装しなければならない。

- 短期記憶
- 長期記憶

### 11.2 短期記憶

目的:

- 直近イベントの相関付け
- 一時的な作業文脈の保持
- 複数ステップタスクの継続

特性:

- 境界単位でスコープされる
- TTL により失効する
- やや豊かな元コンテキストを保持してよい
- 捨てやすいことを重視する

例:

- 関連Slackスレッドの直近事実
- タスクに関係する最近のメール往復
- 直近カレンダー解釈
- 進行中コーディングタスクの一時メモ

### 11.3 長期記憶

目的:

- 複数タスクにまたがって有効な安定事実を保持する

特性:

- 境界単位でスコープされる
- 短期記憶や人間確認から慎重に昇格される
- 生の雑多な本文ではなく抽出済み事実を持つ
- 量より信頼度を重視する

例:

- 人物と役割の対応
- 定例会情報
- 正式なプロジェクトURL
- 安定した好みや運用ルール

### 11.4 昇格ルール

短期記憶から長期記憶への昇格には、少なくとも以下のいずれかを求める。

- 反復観測
- ユーザー確認
- 安定事実であることの高信頼抽出

### 11.5 分離ルール

Work と Private の記憶ストアは、論理的にも物理的にも分離しなければならない。

---

## 12. Shared Coding Executor

### 12.1 概念

Shared Coding Executor は、Work Crew と Private Crew の双方が利用する共有ランタイムである。ただし、共有文脈記憶にはしない。

### 12.2 実行バックエンド

Shared Coding Executor は以下をサポートする。

- ユーザーのローカルマシンでのコーディング実行
- 専用サーバーやワーカーによるリモートコーディング実行

### 12.3 ローカルコーディング支援

ローカルコーディング実行は必須である。ユーザーは今後も Claude Code や Codex をローカルで直接利用し続けるためである。

ローカル側は以下を支援する。

- プロンプト準備
- 差分要約
- 次のコーディングステップ提案
- 小さなローカル修正
- 必要時のリモート委譲

### 12.4 リモートコーディング支援

リモートコーディング実行は以下のために必須である。

- 長時間ジョブ
- 重い調査
- 大きめの実装
- テストと検証
- 並列実行

### 12.5 共有してよいものと分離すべきもの

共有してよい実装要素:

- ジョブキュー
- ローカル実行器抽象
- リモート実行器抽象
- Claude Code / Codex 起動アダプタ
- テスト実行ラッパ

各実行要求ごとに分離すべきもの:

- boundary
- policy scope
- workspace path
- allowed tools
- memory refs
- credentials scope

Executor 自体は境界横断の再利用メモリを持たない。

---

## 13. Task Packet 契約

### 13.1 目的

task packet は、文脈クルーから Shared Coding Executor に渡す境界付きリクエストオブジェクトである。

これは「文脈処理系」と「コーディング実行系」を分ける主要な安全境界である。

### 13.2 スキーマ

```yaml
task_packet:
  packet_id: string
  boundary: work | private
  requester: work_crew | private_crew
  execution_target: local | remote
  repo:
    path: string
    branch: string?
  objective:
    title: string
    description: string
    success_criteria: string[]
  context:
    summary: string
    relevant_facts: string[]
    related_links: string[]
  memory_refs:
    short_term: string[]
    long_term: string[]
  permissions:
    filesystem: read_only | workspace_write
    network: none | limited | normal
    git: read_only | branch_write
    external_comms: forbidden
  tools:
    allow:
      - claude_code
      - codex
      - shell
      - tests
  outputs:
    require_patch: boolean
    require_summary: boolean
    require_test_results: boolean
  provenance:
    task_id: string
    created_at: datetime
```

### 13.3 Redaction Rule

task packet には、コーディングや調査に必要な最小限の文脈のみを含める。

生の inbox 内容や、無制限のコミュニケーション履歴をそのまま入れてはならない。ただし、明示的に必要な場合は個別許可する。

---

## 14. Executor 契約

### 14.1 契約概要

Shared Coding Executor は、有効な task packet を受け取ったら以下を行う。

1. ポリシーと実行対象を検証する
2. ローカルまたはリモートで実行する
3. 構造化結果を生成する
4. クルーの記憶を直接変更せず結果を返す

### 14.2 想定出力

Executor の結果には少なくとも以下を含める。

- 完了状態
- 実施内容の要約
- 必要に応じた patch / diff 参照
- テストや検証の結果
- 次の一手の提案
- 承認が必要な論点

### 14.3 隠れた権限を持たせない

Executor は以下を行ってはならない。

- メール送信
- Slack送信
- LINE WORKS送信
- 記憶の自動昇格
- task boundary の上書き

---

## 15. ルーティングとディスパッチ

### 15.1 Routing

Router は新規イベントを以下に分類する。

- `work`
- `private`
- `ambiguous`

分類には以下を利用する。

- コネクタ種別
- アカウント識別子
- workspace 識別子
- 明示ルール
- 確信度しきい値

### 15.2 Ambiguous への退避

Router が十分な確信を持てない場合、その項目は `ambiguous` に送らなければならない。

### 15.3 Crew から Executor へのディスパッチ

Work Crew または Private Crew は、コーディングタスクを以下のいずれに流すかを決める。

- ローカル
- リモート
- 実行しない

### 15.4 初期ヒューリスティクス

以下の場合はローカル実行を優先する。

- タスクが短い
- 対象リポジトリがすでにローカルで開かれている
- タスクが探索的または対話的である
- ユーザーがそのリポジトリで現在作業中である

以下の場合はリモート実行を優先する。

- タスクが長時間化しやすい
- タスクが重い
- 非同期に進められる
- 並列実行や隔離の恩恵が大きい

---

## 16. 現レポジトリとの対応

### 16.1 現状の強み

現レポジトリは、リモート実行基盤として有用な土台をすでに持っている。

- server orchestration
- worker communication
- WebSocket 更新
- remote worker の概念
- Electron / web UI の基礎

### 16.2 この仕様に対する不足点

一方で、本仕様に対しては以下が不足している。

- Work / Private / Ambiguous の明示的分離
- connector 単位の権限制御
- 二層記憶モデル
- enrichment を含む構造化タスクモデル
- task packet 契約
- ローカル制御面の責務実装
- read-only なコミュニケーションコネクタ

### 16.3 解釈

現在のリポジトリの方向性は間違ってはいない。実行基盤は先行しているが、境界と運用モデルの定義が追いついていない、という評価である。

---

## 17. 実装優先順位

### Phase 1

- `work`、`private`、`ambiguous` の名前空間を定義する
- 承認ポリシーの枠組みを定義する
- タスクと enrichment の構造化スキーマを定義する
- 短期記憶 / 長期記憶スキーマを定義する

### Phase 2

- Router を実装する
- Work Crew / Private Crew のローカルストアを実装する
- テキスト入力から構造化タスクへの取り込みを実装する
- evidence と enrichment の書き込みを実装する

### Phase 3

- task packet 契約を実装する
- 既存のローカル / リモートコーディング実行を新契約に適合させる
- 実行基盤は共有しつつ、文脈は分離する

### Phase 4

- 仕事メール、仕事Slack、仕事カレンダーの read-only コネクタを実装する
- LINE WORKS の read-only / draft-only computer use 補助を導入する
- 私用コネクタを拡張する

### Phase 5

- 短期記憶から長期記憶への昇格精度を改善する
- ambiguous review フローを改善する
- 必要に応じて private 側の権限を拡張する

---

## 18. 未確定事項

以下は現時点では意図的に未確定とする。

- ambiguous へ送る確信度しきい値
- private 側の正確な write ポリシー
- work カレンダー write の最終範囲
- 人間可読 sidecar の最終フォーマット
- sidecar を Markdown に残すか、完全にDBビューへ寄せるか

---

## 19. 最終方針

本システムは、境界を強く意識したアンビエントオペレータとして構築する。

そのために、以下を守る。

- タスク入力は軽く保つ
- 元文面は保持する
- 根拠付きで文脈を補足する
- 仕事と私用の状態を分離する
- コーディング実行基盤は安全に共有する
- 対外的責任は人間が最終判断する

これを本番運用モデルの基準とする。
