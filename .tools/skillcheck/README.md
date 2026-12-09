# skillcheck — pi 専用のスキル評価 CLI

原作は [mizchi/skills の waxa](https://github.com/mizchi/skills/tree/main/tools/waxa)。ここでは pnpm・Bun・pi 向けに改変したローカルツールとして skillcheck を提供します。

## セットアップ

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm skillcheck --help
```

## 評価する

PATH 上に pi があり、provider に認証済みであること。`pi --list-models` で確認した `provider/model-id` を `config.model` に明示してください。モデルを呼ぶので費用が発生する場合があります。

```sh
pnpm skillcheck eval.yaml --task create-from-workspace
pnpm skillcheck eval.yaml --baseline
pnpm skillcheck iterate eval.yaml --max 3
pnpm skillcheck compare eval.yaml --models provider/model-a,provider/model-b
pnpm skillcheck variant eval.yaml --base agents-md-should-be --candidate candidate-skill
```

評価対象の実行も LLM 採点も隔離した pi の print セッションで行います。pi は JSON モードで起動し、応答テキストと token/cost（`usage`）を取得して、コンソールと `.results/<skill>/iteration-N/` の `timing.json` / `grading.json` / `benchmark.json` に記録します。実行・タイムアウト・採点・JSON 解析の失敗は非ゼロ終了です。

評価対象の skill は `--skill <SKILL.md>` で登録した 1 つだけで、system prompt の `<available_skills>` に広告されます。本文はプロンプトに入れず、executor が `read` で読むかどうかに委ねます。読んだかどうかは試行ごとの `skill_invoked`、コンソールの `Skill fired:`、`timing.json`、`benchmark.json` の `skill_invocation` で確認できます。1 ターン目の終了時点で未発火の with_skill 試行は即座に pi を打ち切り、採点せず失敗（`_skill_not_fired`）とします。またタスクに `expected.max_tokens` を指定するとターン境界で累計トークン超過時に即座に打ち切り（`_token_limit`）、`eval.yaml` に `regression` を定義すると単回実行で baseline との品質・効率回帰ゲートが自動で走ります（スキップは `--no-regression`）。executor のツールは既定で `read` だけで、追加は `config.tools` で許可します。

## 評価データ

スキルディレクトリで `bun ../.tools/skillcheck/src/cli.ts init` を実行すると、`evals/eval.yaml` と typical・edge のシナリオを生成します。モデル・シナリオ・採点基準のプレースホルダーは必ず編集してください。

```text
<skill>/
├── SKILL.md
└── evals/
    ├── eval.yaml
    ├── tasks/*.yaml
    └── ledger.yaml           # iterate で生成
```

| grader | 用途 |
| --- | --- |
| `text` | `regex_match` / `regex_not_match` |
| `code` | 出力を `output` として渡す JavaScript の `assertions` |
| `self-report` | 自己報告の各 phase、曖昧点数、再試行数 |
| `llm` | `rubric` による pi 採点 |

`code` grader は評価 YAML 内の JavaScript を Bun で実行するため、信用できない YAML は実行しないでください。結果は `.results/<skill>/iteration-N/` に保存します。

## 静的監査

```sh
pnpm check:skills
pnpm skillcheck audit path/to/skill --json
```

YAML frontmatter、名前とディレクトリの一致、必須項目・長さ、本文の長さ、直下のスクリプトの疑わしいパターンを検査します。
