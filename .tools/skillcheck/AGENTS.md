# skillcheck の開発

## 目的と範囲

Agent Skill を評価するローカル CLI だ。`<skill>/SKILL.md` を pi の skill として executor に読み込ませ、隔離した pi の print セッションから得たテキスト応答を grader で採点し、`.results/<skill>/iteration-N/` に残す。反復ループ（iterate）とスキルの静的監査（audit）も同じ CLI が担う。

扱わないのは、評価対象のスキル本文やシナリオの内容そのもの、そして LLM による「A と B のどちらがよいか」の直接判定だ。compare と variant が客観軸だけで比較するのは、位置バイアスと自己選好バイアスで小規模な n の判定が揺れるためだ。

## 判断の基準にするもの

- 原作は mizchi/skills の waxa。skillcheck は pnpm・Bun・pi 向けに改変した独立ツールであり、上流の実装を正解としてそのまま取り込まない。経緯は README.md に、概念的な由来は src/cli.ts の冒頭コメントに書いてある。
- ディレクトリレイアウトと成果物の形は agentskills.io の evaluating-skills / workspace shape に合わせている。レイアウトの判定は resolveLayout のコメントを読む。
- 反復の収束条件（unclear 0 が 2 回連続）と比較の判断軸は empirical-prompt-tuning の方法論に由来する。ルールを変えるときはこの方法論に照らす。

## 責務の境界

- src/cli.ts が CLI の全体実装、src/cli.test.ts が bun test の検証。1 ファイルに集まっているのは現状であって、分割してはいけないという制約ではない。
- executor も LLM judge も executePi を通す。pi を `--no-skills --no-mcp --no-extensions --no-context-files` などで隔離し、テキスト応答だけを扱う。評価対象の skill は `--skill <SKILL.md>` で登録し、検証環境にはその 1 つだけを載せる。executor には既定で `read` を渡すだけで、本文は自前で連結しない。ここを分けると評価の再現性が失われる。
- skillcheck はスキル側に評価ロジックを持ち込まない。読むのは SKILL.md と evals/ の YAML、書くのは evals/ の生成物（init のテンプレート、iterate の ledger.yaml）と実行結果の .results/ までだ。
- code grader は eval.yaml 内の JavaScript を Bun で実行する。信用できない YAML を評価に渡さない。

## 守る条件

- 設定は明示値を要求する。model は `provider/model-id` 形式で pi --list-models の結果を使い、不正な値を既定値に逃がさない。
- pi の実行・タイムアウト・judge の失敗は非ゼロ終了にする。失敗を pass や CONVERGED に数えると反復ループが壊れる。
- SKILL.md の frontmatter に name と description が無ければモデルを呼ぶ前に失敗させる。pi は description の無い skill を読み込まないため、黙って skill なしの評価になるのを避ける。
- executor が実際に SKILL.md を読んだかを応答ストリームの tool 呼び出しから判定し、`skill_invoked` として試行ごとに残す。1 ターン目で未発火の with_skill 試行は即座に pi を打ち切って採点せず失敗させる（`_skill_not_fired`）。タスクごとの `expected.max_tokens` 超過時もターン境界で打ち切って `_token_limit` で失敗させる。`eval.yaml` に `regression` があれば単回実行で baseline との効率・品質回帰ゲートを走らせる（`--no-regression` でスキップ）。
- Self-report は executor 出力の末尾に構造化ブロックとして強制し、抽出して grader に渡す。省略するのは task が require_self_report を明示的に false にしたときだけ。
- レイアウトは skill-local（`<skill>/evals/eval.yaml`）を優先し、monorepo-legacy は後方互換のため残す。
- ランタイムは Bun だ。Bun.YAML / Bun.spawn / Bun.Glob / import.meta.main を使い、依存は pnpm の lockfile で固定する。

## 検証

検証のコマンドと変更の進め方は docs/development.md、検証すべき不変条件は docs/verification.md を参照する。
