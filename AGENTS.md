# AGENTS.md

## 目的と範囲

自作の Agent Skill と、その評価シナリオを管理するリポジトリ。
スキルの内容は `<skill>/SKILL.md`、期待する振る舞いは `<skill>/scenarios/*.yaml` に記述する。

## 検査と評価

- PATH 上の `sukiruzu` を使う。`just lint` で全スキルを検査し、`just fix` で修正・整形する。
- 評価を明示的に依頼されたときだけ `just eval <skill>` を実行する。実行と採点には pi を使う。
- 共通設定はルートの `sukiruzu.yaml` に置く。スキルごとの試行回数や並列度は `<skill>/sukiruzu.yaml` に置く。

## 責務の境界

- `<skill>/SKILL.md` は実行エージェントに渡す指示。評価ロジックは持ち込まない。
- `<skill>/eval.yaml` に実行対象と共通の制約を設定する。
- `<skill>/scenarios/*.yaml` に入力と採点基準を記述し、本文との対応を確認する。
  必要なファイルは `<skill>/fixtures/` に置き、シナリオの `env.fixtures` に列挙する。
  使用可能なツールは `env.tools` に指定する。通常シナリオの制限時間を変更する場合は `scenario.timeout` で `eval.timeout` を上書きする。
- `README.md` はリポジトリの利用者向け説明。スキルや評価の詳細をここに複製しない。
