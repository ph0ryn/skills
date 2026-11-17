# skillcheck のアーキテクチャ

実装は `src/cli.ts` の単一ファイルで、型定義、ヘルパー、実行境界、grader、サブコマンドの順に並ぶ。`src/cli.test.ts` が外から見る振る舞いを検証する。成立条件や終了コードは spec.md を参照する。

## 実行境界

`executePi` が executor と judge の両方を通る唯一の境界だ。pi の起動引数を組み立て、stdin にプロンプトを渡し、タイムアウトで SIGKILL する。モデル ID と timeout の検証もここで行い、非ゼロ終了をそのままエラーに変換する。実行側は `runOneTrial`、採点側は `gradeLlm` がこの境界を呼ぶ。境界を二分すると隔離条件がずれ、再現性が失われる。

ツールの allowlist は `executePi` の引数で受け取り、`--tools <csv>` に変換する。空なら `--no-tools` のまま。`runOneTrial` だけが `config.tools` を渡し、`gradeLlm` は渡さないので judge は常にツール無しだ。`--system-prompt` の文言も allowlist の有無で切り替え、ツール有効時に「外部ツールを呼ぶな」と矛盾しないようにする。pi のツールは `bash` 単位で、`curl` と `jq` だけを選ぶ粒度はない。

`executePi` は `--mode json` の NDJSON を読み、assistant の text ブロックを連結した応答と、各 assistant メッセージの `usage` を合算した token/cost を返す。parse できない行や assistant メッセージが無い場合は失敗にする。テキストモードは token 情報を捨てるため使わない。セッションの再利用はしない。 executor の usage は `TaskTrial`、judge の usage は `GraderResult` に入り、成果物と benchmark に集約される。

## レイアウト解決

`resolveLayout` が eval.yaml の配置から skillDir と workspaceRoot を決める。eval.yaml の親が `evals` で `../SKILL.md` が存在すれば skill-local と判定し、そうでなければ `.skillcheck.yaml` を上位へ探索する monorepo-legacy に落ちる。`.skillcheck.yaml` が見つからない場合はスキルディレクトリの親を workspaceRoot とする。成果物は `<workspaceRoot>/.results/<skill>/iteration-N/` に置く。

`variant` は skillOverride で skillDir を差し替え、同じ eval.yaml とタスクのままで別の SKILL.md を読ませる。

## 試行と採点の流れ

`runTask` が trials_per_task の回数だけ `runOneTrial` を呼ぶ。プロンプトはスキル本文、シナリオ、Self-report の要求を連結して作り、baseline のときはスキル本文を外す。grader は eval 共通と task 固有を連結し、`_output_contains` を先頭に置く。text / code / self-report は同期的に動き、llm だけが `gradeLlm` を通じて pi を呼ぶ。

`pythonToJs` は `len(x)` と `in` / `not in` だけを JavaScript に読み替える狭い shim だ。`code` grader は `new Function` で JavaScript を実行するため、eval.yaml が信用できることが前提になる。

Self-report は `extractSelfReport` が出力内の `## Self-report` 以降を正規表現で分解する。節が欠けていても「見つからない」ではなく phase の missing として扱う。

## 成果物の書き出し

`persistTaskOutputs` が試行ごとのテキストと timing.json / grading.json を config 別に書く。`writeBenchmark` が passRate と所要時間の平均・標準偏差をまとめ、baseline があるときは差を計算する。`nextIterationNumber` は `iteration-N` ディレクトリの最大値から次を決める。

## 反復ループ

ledger は eval 名と skill 名、ルールごとの `seen_in`、イテレーションごとの集計を持つ。`classifyUnclear` がルールを小文字化して照合し、新規と再出現を分ける。収束判定は直前の zero-unclear 連続回数を ledger から復元するため、実行を分けても通算される。parallel は baseline を伴わずタスクが 2 件以上のときだけ有効で、それ以外は直列に固定される。

## 依存の方向

Bun の `Bun.YAML` / `Bun.spawn` / `Bun.Glob` と Node の fs / path に直接依存する。外部サービスとの接点は pi のプロセスだけだ。型は TypeScript の strict を使い、`moduleResolution: Bundler`、`noEmit` の設定を持つ。依存は pnpm の lockfile で固定する。
