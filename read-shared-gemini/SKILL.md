---
name: read-shared-gemini
description: Read Gemini share links (share.gemini.google/<token>, g.co/gemini/share, gemini.google.com/share) via the public batchexecute RPC. Defines payload schema, displayed-message filtering/indexing rules, and staged reading discipline to minimize context token usage.
---

# read-shared-gemini

## Endpoint & Error Gate

- 対応 URL: `share.gemini.google/<token>`、`g.co/gemini/share/<token>`、`gemini.google.com/share/<id>`。短縮リンクはブラウザ `User-Agent` でリダイレクト先から 32 桁 hex `<share_id>` のみ取得する（RPC は短縮トークン不可）。
- 公開 RPC（認証・Cookie 不要）で temp file に保存する:
  `POST https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=ujx1Bf&source-path=/share/<share_id>&hl=en-US&rt=c`
  - body: `f.req=[[["ujx1Bf","[null,\"<share_id>\",[4]]",null,"generic"]]]`（内側 JSON は 1 重エスケープ必須。素の JSON は HTTP 400）
  - headers: ブラウザ `User-Agent`、`X-Same-Domain: 1`、`Referer: https://gemini.google.com/`
- HTML `/share/<id>`（JS シェル）は取得・閲覧しない。
- フレーミングとエラーゲート: 先頭 `)]}'` の後に長さ行と JSON 配列行が交互に続く（**長さ行は実バイト長とずれるため無視し、`[` で始まる行をそのまま JSON パースする**）。失敗時も HTTP 200。`wrb.fr` エントリの `entry[2]`（`data`）が `null` なら取得不能（削除・非公開・非存在は区別不可）として、推測せず `data` が `null` である旨とエラーコード（`entry[5]`、例: `[5]`）を報告して停止する。

## Schema & Filtering Rules

生レスポンスは 120KB 超。全体を一括読みせず、`wrb.fr` の `data` を JSON パースした `root = d[0]` から必要箇所だけ 1 クエリで取る。

- **概要（`root[2:]`）**: 数百文字なのでそのまま読む（公開日時は `root[4]` の Unix `[秒, ナノ秒]`）。モデル関連メタデータのラベルは thinking level 等の UI 表示値でありモデル名ではないため、値をそのまま扱い言い換えない。
- **会話（`root[1][]` → `displayed`）**: `turn[3]` は検索・思考・レイアウト木で 1 turn 数十 KB に膨らむため全体を読まない。各 turn から `user`・`assistant` を別メッセージ（1 turn 最大 2 件、`user` → `assistant` 順）としてフラットに並べ、空本文（空白正規化後）を除外した**後**に 1 基準の連番（`1..N`）を振る:
  1. `user`: `turn[2][0][0]`（`turn[2][0][1:]` は添付メタデータ）
  2. `assistant`: `turn[3][0][0][1]` 内の文字列要素を結合

## Staged Reading

コンテキストを圧迫しないよう、いきなり全本文を読み込まず段階的に取り出す。生レスポンスや RPC フレーミングは出力しない。

- まず概要（タイトル・モデル関連メタデータ・公開日時・`displayed` 件数）と目次（連番・role・先頭 60〜90 文字程度の抜粋）で全体像を把握する。
- 詳細が必要なメッセージだけ番号（0-based `N-1`）で本文を取り出す。全文展開は必要なときだけ行う。

## Data Constraints

- assistant 本文の出典リンクは `https://www.google.com/search?q=<元URL>` 形式（`q` から元 URL を復元可）。`[invalid URL]` はモデル側で置換された箇所であり復元不可。
- 思考ステップは要約のみで完全な chain-of-thought は含まれない。
- 添付は本文に含まれずバイナリもない。確認時は `turn[2][0][1:]`（空なら添付なし）内のネスト配列を読み、ファイル名（マスク表示）や MIME 型はそのまま扱う。
