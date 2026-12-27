# ph0ryn/skills

自作のAgent Skillsと、その評価シナリオを管理するリポジトリ

## skills

|skill|description|
|---|---|
|[`agents-md-should-be`](agents-md-should-be/SKILL.md)|AGENTS.mdの作成・レビュー・整理。開発の初期判断に必要な前提（目的・参照基準・責務境界・制約）だけを選び、現状と維持すべき方針を区別して、詳細の転記や正本の増設を避ける。|
|[`docs-should-be`](docs-should-be/SKILL.md)|docs/の整理・執筆・維持。spec / architecture / verification / development を軸に各文書が答える問いを一意にして、責務の混在と重複を避ける。|
|[`explain-code`](explain-code/SKILL.md)|コードや差分から、読者に合わせて振る舞い・仕組み・実装の理由を説明する。|
|[`go-destructively`](go-destructively/SKILL.md)|明示起動した依頼で後方互換性を捨て、新仕様に統一する。ローカル設定はその場で移行する。|
|[`madoguchi`](madoguchi/SKILL.md)|明示起動したセッションで依頼を整理し、調査・実装・検証をワーカーに委譲する。[`orchestration-should-be`](orchestration-should-be/SKILL.md) が必要。|
|[`orchestration-should-be`](orchestration-should-be/SKILL.md)|複数エージェントでの協調運用。判断・前提・詰まりは親へ上げ、深さのあるバグ調査や分からない系の探索はワーカーへ委譲する基準。|
|[`read-shared-chatgpt`](read-shared-chatgpt/SKILL.md)|ChatGPTの共有リンクから会話を読み取る。JSON API からタイトル・目次・トランスクリプトを段階的に取り出し、生 JSON や冗長フィールドをコンテキストに出さない。|
|[`read-shared-gemini`](read-shared-gemini/SKILL.md)|Geminiの共有リンクから会話を読み取る。公開 batchexecute RPC からタイトル・目次・トランスクリプトを段階的に取り出し、生レスポンスや冗長フィールドをコンテキストに出さない。|
|[`readme-should-be`](readme-should-be/SKILL.md)|リポジトリの用途に合わせた README の作成・整理・レビュー。|
|[`think-like-astra`](think-like-astra/SKILL.md)|機能のイメージから目的と制約を読み取り、例に挙がった実装案に縛られずに設計する。|
|[`write-pr-comment`](write-pr-comment/SKILL.md)|PR template がないとき・細かい指定がないときの PR 説明文の作成・整理。技術詳細を `Implementation` に閉じ込め、他を観測的な記述に保つ。|

## LICENSE

MIT
