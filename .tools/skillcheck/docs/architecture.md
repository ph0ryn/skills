# skillcheck のアーキテクチャ

実装は `src/cli.ts` の単一ファイルで、型定義、ヘルパー、実行境界、grader、サブコマンドの順に並ぶ。`src/cli.test.ts` が外から見る振る舞いを検証する。成立条件や終了コードは spec.md を参照する。

## 実行境界

`executePi` が executor と judge の両方を通る唯一の境界だ。pi の起動引数を組み立て、stdin にプロンプトを渡し、タイムアウトで SIGKILL する。モデル ID と timeout の検証もここで行い、非ゼロ終了をそのままエラーに変換する。実行側は `runOneTrial`、採点側は `gradeLlm` がこの境界を呼ぶ。境界を二分すると隔離条件がずれ、再現性が失われる。

評価対象の skill は `--skill <SKILL.md>` として executor の pi にだけ渡す。`--no-skills` はディスカバリだけを止めるので、operator の環境に入っている skill が評価に混ざらない。judge の呼び出しには `--skill` を付けない。`--system-prompt` はプロンプト全体を置き換えるため、`<available_skills>` の広告は `skillPromptSection` が frontmatter から描画して executor の system prompt に足す。

ツールの allowlist は `executePi` の引数で受け取り、`--tools <csv>` に変換する。executor は既定で `read` を持ち、`config.tools` はそこへの追加だ。judge は空なので `--no-tools` のまま。`runOneTrial` だけが `executorTools` の結果を渡し、`gradeLlm` は渡さないので judge は常にツール無しだ。`--system-prompt` の文言も allowlist の有無で切り替え、ツール有効時に「外部ツールを呼ぶな」と矛盾しないようにする。pi のツールは `bash` 単位で、`curl` と `jq` だけを選ぶ粒度はない。

`executePi` は `--mode json` の NDJSON を逐次読みして行単位で解析し、assistant の text ブロックを連結した応答と、各 assistant メッセージの `usage` を合算した token/cost を返す。逐次読みは発火期限のためで、期限までに SKILL.md を指す tool 呼び出しが無ければ子プロセスを kill する。parse できない行や assistant メッセージが無い場合は失敗にする。テキストモードは token 情報を捨てるため使わない。セッションの再利用はしない。 executor の usage は `TaskTrial`、judge の usage は `GraderResult` に入り、成果物と benchmark に集約される。

## レイアウト解決

`resolveLayout` が eval.yaml の配置から skillDir と workspaceRoot を決める。eval.yaml の親が `evals` で `../SKILL.md` が存在すれば skill-local と判定し、そうでなければ `.skillcheck.yaml` を上位へ探索する monorepo-legacy に落ちる。`.skillcheck.yaml` が見つからない場合はスキルディレクトリの親を workspaceRoot とする。成果物は `<workspaceRoot>/.results/<skill>/iteration-N/` に置く。

`variant` は skillOverride で skillDir を差し替え、同じ eval.yaml とタスクのままで別の SKILL.md を読ませる。`resolveSkillTarget` が frontmatter の name と description を検証し、`skillPromptSection` がそれを `<available_skills>` の広告に変換する。

## 試行と採点の流れ

`runTask` が trials_per_task の回数だけ `runOneTrial` を呼ぶ。プロンプトは scenario と Self-report の要求だけで、skill 本文は入れない。skill ありのときは登録と広告だけを加え、baseline では両方を外す。したがって本文が executor に届くかは、モデルが `read` を呼ぶかどうかに懸かっている。grader は eval 共通と task 固有を連結し、`_output_contains` を先頭に置く。text / code / self-report は同期的に動き、llm だけが `gradeLlm` を通じて pi を呼ぶ。

発火の判定は `executePi` がストリームを読むついでに行う。`tool_execution_start` の `toolName` / `args` と、assistant メッセージの `toolCall` ブロックの引数を直列化し、SKILL.md の絶対パスか cwd からの相対パスを含めば `skillInvoked` を立てる。`read` に限らないのは、`bash` を allowlist した評価で `cat` 経由の読み込みも発火と数えるためだ。

with_skill の試行は、1 ターン目の assistant `message_end` 時点で `skillInvoked` が false ならその場で pi を終了させ、`_skill_not_fired` だけを持つ失敗として返して他の grader を走らせない。タスクに `expected.max_tokens` が指定されている場合は、各ターン境界の累計 `total_tokens` が上限を超えた時点で同様に pi を終了させ、`_token_limit` で失敗にする。`eval.yaml` に `regression` がある単回実行では（`--no-regression` でない限り）baseline を併走させ、品質・トークン効率のゲートを `benchmark.json` の `regression` に残す。

`pythonToJs` は `len(x)` と `in` / `not in` だけを JavaScript に読み替える狭い shim だ。`code` grader は `new Function` で JavaScript を実行するため、eval.yaml が信用できることが前提になる。

Self-report は `extractSelfReport` が出力内の `## Self-report` 以降を正規表現で分解する。節が欠けていても「見つからない」ではなく phase の missing として扱う。

## 成果物の書き出し

`persistTaskOutputs` が試行ごとのテキストと timing.json / grading.json を config 別に書く。`writeBenchmark` が passRate と所要時間の平均・標準偏差をまとめ、baseline があるときは差を計算する。`nextIterationNumber` は `iteration-N` ディレクトリの最大値から次を決める。

## 反復ループ

ledger は eval 名と skill 名、ルールごとの `seen_in`、イテレーションごとの集計を持つ。`classifyUnclear` がルールを小文字化して照合し、新規と再出現を分ける。収束判定は直前の zero-unclear 連続回数を ledger から復元するため、実行を分けても通算される。parallel は baseline を伴わずタスクが 2 件以上のときだけ有効で、それ以外は直列に固定される。

## 依存の方向

Bun の `Bun.YAML` / `Bun.spawn` / `Bun.Glob` と Node の fs / path に直接依存する。外部サービスとの接点は pi のプロセスだけだ。型は TypeScript の strict を使い、`moduleResolution: Bundler`、`noEmit` の設定を持つ。依存は pnpm の lockfile で固定する。
