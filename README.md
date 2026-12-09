# ph0ryn/skills

自作のAgent Skillsと、その評価シナリオを管理するリポジトリ

## skills

|skill|description|
|---|---|
|`agents-md-should-be`|AGENTS.mdの作成・レビュー・整理。開発の初期判断に必要な前提（目的・参照基準・責務境界・制約）だけを選び、現状と維持すべき方針を区別して、詳細の転記や正本の増設を避ける。|
|`read-shared-chatgpt`|ChatGPTの共有リンクから会話を読み取る。JSON API からタイトル・目次・トランスクリプトを段階的に取り出し、生 JSON や冗長フィールドをコンテキストに出さない。|
|`docs-should-be`|docs/の整理・執筆・維持。spec / architecture / verification / development を軸に各文書が答える問いを一意にして、責務の混在と重複を避ける。|
|`read-shared-gemini`|Geminiの共有リンクから会話を読み取る。公開 batchexecute RPC からタイトル・目次・トランスクリプトを段階的に取り出し、生レスポンスや冗長フィールドをコンテキストに出さない。|
|[`explain-code`](explain-code/SKILL.md)|コードや差分から、読者に合わせて振る舞い・仕組み・実装の理由を説明する。|
|[`orchestration-should-be`](orchestration-should-be/SKILL.md)|複数エージェントでの協調運用。判断・前提・詰まりは親へ上げ、深さのあるバグ調査や分からない系の探索はワーカーへ委譲する基準。|
|[`readme-should-be`](readme-should-be/SKILL.md)|リポジトリの用途に合わせた README の作成・整理・レビュー。|
|`skillcheck-eval`|skillcheck の評価シナリオ設計、grader 選択、Self-report と ledger の解釈。iterate の結果から収束・発散を判断する。|
|[`write-pr-note`](write-pr-note/SKILL.md)|PR template がないとき・細かい指定がないときの PR 説明文の作成・整理。技術詳細を `Implementation` に閉じ込め、他を観測的な記述に保つ。|

## LICENSE

MIT
