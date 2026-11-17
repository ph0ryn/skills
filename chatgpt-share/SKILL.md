---
name: chatgpt-share
description: ChatGPTの共有リンク（/share/<uuid>）から会話を読み取る。JSON API の取得方法と、概要・目次・本文を jq で読む方法を示す。共有リンクの中身確認や文字起こしに使う。
---

# ChatGPT共有リンクの読み取り

## 取得

```bash
TMP=$(mktemp)
curl -sS -A "Mozilla/5.0" -o "$TMP" -w '%{http_code}\n' "https://chatgpt.com/backend-api/share/<uuid>"
```

200 以外は `$TMP` の `.detail.code` を読む。HTML 側（`/share/<uuid>`）は JS シェルなので使わない。

## 読み方

生 JSON は 1MB を超え、大半がメタデータと冗長な木だ。jq で必要な形にしてから読む。

### 概要

```bash
jq -r '"title\t\(.title // "(none)")\nmodel\t\(.default_model_slug // "(none)")\ncreated\t\(.create_time | todate? // "(none)")\nnodes\t\(.linear_conversation | length)\ndisplayed\t\([.linear_conversation[] | select(.message? != null and .message.weight > 0 and (.message.author.role == "user" or .message.author.role == "assistant") and .message.content.content_type == "text") | .message.content.parts | map(select(type == "string")) | join(" ") | gsub("\\s+"; " ") | select(length > 0)] | length)\npublic\t\(.is_public // false)"' "$TMP"
```

`nodes` は生のノード数、`displayed` は空ブロックを除いたメッセージ数。

### 目次

```bash
jq -r '
  .linear_conversation[]
  | select(.message? != null and .message.weight > 0 and (.message.author.role == "user" or .message.author.role == "assistant") and .message.content.content_type == "text")
  | .message as $m
  | ($m.content.parts | map(select(type == "string")) | join(" ") | gsub("\\s+"; " ") | select(length > 0)) as $text
  | "[\($m.author.role[0:1])] \($text[0:90])"
' "$TMP" | nl -ba
```

### 本文

```bash
jq -r '
  .linear_conversation[]
  | select(.message? != null and .message.weight > 0 and (.message.author.role == "user" or .message.author.role == "assistant") and .message.content.content_type == "text")
  | .message as $m
  | ($m.content.parts | map(select(type == "string")) | join("\n") | gsub("\n{3,}"; "\n\n") | select(length > 0))
  | "[\($m.author.role)] \(.)"
' "$TMP"
```

### 一部だけ

目次の行番号 N のメッセージだけ出す（`nth` には N-1）。

```bash
jq -r 'nth(0; .linear_conversation[] | select(.message? != null and .message.weight > 0 and (.message.author.role == "user" or .message.author.role == "assistant") and .message.content.content_type == "text") | .message.content.parts | map(select(type == "string")) | join("\n") | select(length > 0))' "$TMP"
```

## フィールドの扱い

### トップレベル

| フィールド | 扱い | 理由 |
| --- | --- | --- |
| `.linear_conversation` | 必見 | 会話本体。読み取り対象はここだけ |
| `.title` | 必見 | 会話タイトル |
| `.create_time` / `.update_time` | 必見 | 作成・更新日時（unix float） |
| `.default_model_slug` | 必見 | 既定モデル |
| `.is_public` / `.is_indexable` | 補助 | 公開・検索可否の確認 |
| `.conversation_id` | 低 | share UUID の照合程度 |
| `.backing_conversation_id` | なし | 実体会話の別 IDで、share UUID とは一致しない |
| `.mapping` | なし | `linear_conversation` の元になった木。参照するのはフラット化された linear だけ |
| `.moderation_results` / `.moderation_state` | なし | モデレーション内部情報 |
| `og_*` | なし | SNS カード用メタ |
| `x_metadata_policy` / `sugar_item_visible` / `disabled_tool_ids` / `blocked_urls` / `safe_urls` / `context_scopes` | なし | 表示・UI 用メタ |
| `is_archived` / `is_study_mode` / `is_temporary_chat` などの `is_*` | なし | 会話の状態フラグ。本文の取得には不要 |
| `continue_conversation_url` / `current_node` / `highlighted_message_id` / `memory_scope` など | なし | 続行・ナビゲーション用。取得対象外 |

### メッセージ（`linear_conversation[]`）

| フィールド | 扱い | 理由 |
| --- | --- | --- |
| `.message.author.role` | 必見 | `user` / `assistant` の判別。`tool` と `system` を除く |
| `.message.content.content_type` | 必見 | `text` だけを本文として読む |
| `.message.content.parts` | 必見 | 本文。文字列要素だけを結合する |
| `.message.weight` | 必見 | UI 表示対象は `> 0`。system の空ダミー除外に使う |
| `.id` / `.children` / `.parent` | なし | 木の構造。`linear_conversation` を使うので不要 |
| `.message.metadata` / `.recipient` / `.status` / `.create_time` | なし | 表示・内部用メタで本文ではない |

## 制限

- `shared_conversation_deleted` は削除済み／非公開を意味する
- `tool` 出力は `The output of this plugin was redacted.` に置換済み。検索結果は取得不可
- `thoughts` / `reasoning_recap` は要約のみ。思考全文は非公開
- assistant の `text` には UI 表示対象のステップ行も混ざる
- assistant の `text` には完了前の部分テキストが混ざることがある（完成版の prefix で、完成版と並ぶ）
- 本文には `<Link/>` / `<Entity/>` などのインラインタグが残る。属性値も本文の一部
- `message` が無いノードは `.message? != null` で除く
