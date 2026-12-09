# skillcheck の仕様

skillcheck は、Agent Skill を pi の skill として blank-slate executor に読ませたシナリオ実行を採点し、結果をファイルとして残す CLI だ。評価対象のスキルを書くことと、モデル同士を直接比較することはこの CLI の責務に含まれない。後者を避けるのは、位置バイアスと自己選好バイアスが小規模な比較を揺らすためだ。

## 入力

`<skill>/SKILL.md` と `<skill>/evals/eval.yaml`、`eval.yaml` が指す `tasks/*.yaml` を読む。SKILL.md には frontmatter の `name` と `description` が要る。pi は description の無い skill を読み込まず、name を skill の識別子にするため、どちらかが欠けた SKILL.md はモデルを呼ぶ前に失敗させる。eval.yaml の `skill` は小文字の kebab-case でなければならない。`config.model` は `provider/model-id` 形式で、明示的に指定されなければならない。`config.timeout_seconds` は正の数、`config.trials_per_task`・`config.workers`・タスクごとの `expected.max_tokens`（任意）は正の整数であること。`config.tools` を指定する場合、pi のツール名（英数字・`_`・`*` のみ）の配列でなければならない。`regression` を指定する場合はマッピングで、`enabled`（既定 true）・`min_pass_rate_delta`（[-1, 1]、既定 0）・`require_gain_or_savings`（既定 true）・`max_token_ratio`（正の数、任意）を受け付ける。違反した設定は受け付けない。

## 出力

各タスクの試行ごとに `output-trial-<n>.txt`、`timing.json`、`grading.json` を、with_skill と without_skill の別で残す。配置は `.results/<skill>/iteration-N/<task.id>/<config>/` だ。`timing.json` は executor の `token_usage`（input / output / cache_read / cache_write / reasoning / total_tokens / cost_usd）を試行ごとと合計で持ち、試行ごとの `skill_invoked` とその集計も持つ。`grading.json` は `judge_token_usage` を持つ。イテレーションには `benchmark.json` が付き、`skill_invocation`（試行数 / 発火数 / 発火率）と、`run_summary.with_skill` の `token_usage` に加えて baseline を走らせた場合は `run_summary.without_skill` と `delta`（total_tokens / cost_usd の差）、回帰試験を有効にした場合は `regression`（合否・理由・全体およびタスクごとの差分）が入る。反復ループの状態は `evals/ledger.yaml` に残る。

grader の判定は、各 grader の pass 数を全 grader 数で割った passRate として現れる。`expected.output_contains` は常に検査され、指定文字列のうち出力に含まれる割合が点になる。タスクの passRate は試行の平均だ。

## 実行と採点

executor と LLM judge は、どちらも隔離された pi の print セッションで動く。JSON モード（`--mode json`）で、スキル探索・MCP・拡張・コンテキストファイルは使わない。テキストモードは token/cost を捨てるため使わない。executor のツールは既定で `read` だけで、`config.tools` を指定するとその allowlist に追加される（`--tools <names>`）。pi のツールは `bash` のような単位で、`curl` と `jq` だけを個別に許可することはできない。LLM judge は `config.tools` の値にかかわらず常にツール無し（`--no-tools`）で、executor に渡したツールを judge が使うことはない。

executor への skill は本文を連結せず、pi の skill 機構に載せる。`--no-skills` で探索を止めたうえで評価対象だけを `--skill <SKILL.md>` で登録し、system prompt に `<available_skills>`（name / description / location）を渡す。pi は `--system-prompt` 指定時にその節を自動で足さないため、この広告は skillcheck が描画する。本文の読み込みは executor の `read` 呼び出しに任せ、プロンプトには `/skill:` も本文も入れない。baseline（without_skill）は `--skill` を渡さず、広告も出さない。judge にはシナリオと出力と rubric だけを渡し、skill も `--skill` も渡さない。

executor が SKILL.md を読んだかは、JSON ストリームの tool 呼び出し（`tool_execution_start` と assistant の toolCall）の引数に SKILL.md のパスが現れたかで判定する。結果は試行ごとの `skill_invoked`、`timing.json` の `skill_invoked` 集計、`benchmark.json` の `skill_invocation` に残す。

with_skill の試行で 1 ターン目の assistant 応答完了（`message_end`）までに SKILL.md が読まれなかった場合、その場で pi を打ち切り、採点せず失敗にする（`_skill_not_fired`）。また、タスクに `expected.max_tokens` を指定した試行では、ターン境界の累計 `total_tokens` が上限を超えた時点で pi を打ち切り、採点せず失敗にする（`_token_limit`）。1 ターン目発火チェックは baseline と judge に適用せず、`expected.max_tokens` は judge に適用しない。

`eval.yaml` に `regression` が定義されている単回実行では、`--no-regression` を付けない限り `without_skill`（baseline）も自動で実行し、skill が無い方が効率的・高品質でないかを判定する。`pass_rate` の差分が `min_pass_rate_delta` 未満、品質向上なし（`delta <= 0`）かつトークン増（`require_gain_or_savings: true`）、またはトークン倍率が `max_token_ratio` 超過のいずれかで失敗（終了コード 1）とする。

pi の JSON ストリームから assistant の text ブロックを連結して出力とし、各 assistant メッセージの `usage` を合算して記録する。JSON として parse できない行や assistant メッセージが無いストリームは失敗として扱い、空の出力で pass にしない。

grader は四種類だ。

| 種類 | 判定 |
| --- | --- |
| `text` | `regex_match` がすべて一致し、`regex_not_match` が一つも一致しないこと |
| `code` | `assertions` の JavaScript がすべて真を返すこと |
| `self-report` | 構造化ブロックの有無、全 phase が OK、unclear と retries の上限 |
| `llm` | rubric に対する judge の PASS / SCORE / REASON |

Self-report は executor の出力末尾に強制する。Phase trace（Understanding / Planning / Execution / Formatting）、Unclear points、Discretionary fill-ins、Retries の四つの節を持つ。`expected.require_self_report` が明示的に false のときだけ省略される。

## サブコマンド

| 呼び出し | 契約 |
| --- | --- |
| `skillcheck <eval.yaml> [--task ID] [--baseline] [--no-regression]` | 単回実行。`--baseline` はスキルあり／なしを両方走らせる。`eval.yaml` に `regression` が定義されていれば自動で回帰試験を行い、`--no-regression` でスキップできる。 |
| `skillcheck iterate <eval.yaml> [--max N] [--task ID]` | 反復実行。ledger に new / reseen のルールを記録し、unclear 0 と全通過が 2 回連続したら CONVERGED、new_unclear が 3 回連続で非減少なら DIVERGENCE-SIGNAL、上限に達したら CAPPED。 |
| `skillcheck compare <eval.yaml> --models CSV [--task ID]` | モデルごとの正答率・所要時間・unclear 数を客観軸だけで比較する。 |
| `skillcheck variant <eval.yaml> --base SKILL --candidate SKILL [--task ID]` | 二つのスキルを同じ軸で比較し、正答率 → unclear 数 → 所要時間の順で推奨を出す。 |
| `skillcheck init [--skill NAME] [--force]` | `<cwd>/evals/` に eval.yaml と typical / edge のシナリオを生成する。既存ファイルは `--force` なしでは上書きしない。 |
| `skillcheck audit [skill-dir ...] [--json]` | SKILL.md の frontmatter、名前とディレクトリの一致、本文長、scripts/ の疑わしいパターン、LICENSE の有無を検査する。引数がなければカレント直下のスキルを走査する。 |

compare と variant は LLM に「A と B のどちらがよいか」を尋ねない。判定がバイアスで揺れるため、推奨は客観軸の序列で決める。

## 終了コード

| 終了コード | 条件 |
| --- | --- |
| 0 | 全タスクが全 grader を通過しエラーがないこと。CONVERGED、audit で error なし、init / compare / variant の正常終了も 0。 |
| 1 | pi・judge・grader の失敗、audit の error、iterate が CONVERGED に至らなかったこと。 |
| 2 | 一致するタスクが 0 件、skill 名を推測できないこと。 |

## 設定の正本

この文書は満たすべき契約だけを保持する。呼び出し例と設定項目の一覧は README.md に任せる。
