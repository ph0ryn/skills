# skillcheck の検証

## 検証の対象

`src/cli.test.ts` が bun test で CLI を subprocess として起動し、一時ディレクトリに置いた偽の `pi` と `claude` で外部モデルを使わずに境界を確認する。偽 pi は呼び出し引数とプロンプトを JSONL に記録し、pass / fail / hang / baseline-fail / judge-fail / no-skill-read / slow-fire の挙動を切り替える。検証する契約は spec.md、内部構造は architecture.md を参照する。

## 不変条件

- すべての pi 呼び出しに共通の隔離フラグが付く。`--print` / `--mode json` / `--no-session` / `--no-mcp` / `--no-extensions` / `--no-skills` / `--no-prompt-templates` / `--no-context-files` / `--no-approve` / `--system-prompt` が必須で、`--output-format` と `--disable-slash-commands` は付かない。
- ツールフラグは役割で分かれる。judge は常に `--no-tools` で、executor は常に `--tools <csv>` を持ち、allowlist は既定の `read` に `config.tools` を足したものになる。`config.tools` が executor にだけ効き judge に漏れないこと、不正なツール名が設定時に失敗することを検証する。
- 実行と採点は同じ pi 境界を通るが、モデルは役割で分かれる。executor は `config.model`、judge は grader の `model` を使う。
- 評価対象の skill は executor の呼び出しにだけ `--skill <skillDir>/SKILL.md` として渡り、その system prompt にだけ `<available_skills>`（name / description / location）が入る。本文も `/skill:` もプロンプトに入らない。baseline は `--skill` も広告も持たない。judge は `--skill` を持たず、プロンプトにも skill 本文が入らない。
- SKILL.md の frontmatter に name か description が欠ける場合、モデルを呼ぶ前に非ゼロ終了する。
- executor が 1 ターン目に SKILL.md を指す tool 呼び出しを出した試行は `skill_invoked: true` として timing.json と benchmark.json に残る。1 ターン目で発火しなかった with_skill 試行は即座に pi を打ち切り、`_skill_not_fired` として採点せず passRate 0・非ゼロ終了になる。
- タスクに `expected.max_tokens` を指定した試行は、ターン境界で累計 `total_tokens` が上限を超えた時点で pi を打ち切り、`_token_limit` として採点せず失敗する。
- `eval.yaml` に `regression` がある場合、単回実行で baseline を併走して効率・品質ゲートを判定し、違反時は非ゼロ終了になる。`--no-regression` 指定時は baseline とゲートをスキップする。
- with_skill と without_skill の成果物が別ディレクトリに残り、trial ごとの出力・timing・grading と benchmark の平均が対応する。2 trials × 実行と judge の 2 役割 × 2 config で 8 回の pi 呼び出しになる。
- executor と judge の token/cost が JSON ストリームの `usage` から集計され、timing.json / grading.json / benchmark.json とコンソールに現れる。不正な JSON 行や assistant メッセージ欠落は空出力で pass にせず失敗する。
- 実行・judge・baseline の失敗は非ゼロ終了し、pass や CONVERGED に算入されない。タイムアウト 0.1 秒のプロセスは 5 秒未満で終わる。
- audit は実際の YAML を解析し、name とディレクトリの不一致や不正な frontmatter を error にする。
- init のテンプレートには `claude` という文字列と `executor:` という設定キーが入らない。iterate は ledger を書き出し、次回起動で読み直す。壊れた ledger は上書きせず失敗する。

## 判定基準

合格は、上記の不変条件が偽の pi に対して成り立つことだ。モデルへの課金や認証は検証に不要で、実モデルの出力に依存する判定はここで扱わない。評価対象の振る舞いの良し悪しは spec.md の grader が決め、この文書は grader と CLI の境界が壊れていないことを確認する。

## 既知の制約

- 偽 pi は JSONL の記録と固定応答しかしない。skill を読むかどうかは実モデルの判断なので、ここで確認するのは引数・プロンプトの形と、届いた tool 呼び出しからの発火判定までだ。実際のモデルが skill を読むか、Self-report を守るかは検証しない。
- 発火期限は実時間で測るため、初回応答が遅いモデルや混雑した provider では、読む予定だった試行を打ち切ることがある。妥当な値を決める計測は持っていないので既定では無効にし、eval ごとの指定に委ねている。
- `code` grader の Python 互換 shim、`parallel` / `workers` の並列実行、audit の suspicious-script と LICENSE 検査は専用のテストを持たない。
- compare / variant の成功時の表と推奨の序列はテストしない。失敗が伝播することだけを確認する。
- audit の既定の走査はカレントディレクトリ直下のスキルに限られる。
