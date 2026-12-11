# AGENTS.md

## 目的と範囲

自作の Agent Skill と、その評価シナリオを管理するリポジトリ。
スキルの内容は `<skill>/SKILL.md`、期待する振る舞いと評価の設定は `<skill>/evals/` が持つ。
この入口では、それらを変更するときの初期判断に必要な前提だけを扱う。評価の実行には別repo [ph0ryn/skillcheck](https://github.com/ph0ryn/skillcheck) のCLI（`bunx skillcheck`、`just setup` でgitタグ依存をinstallする）を使える。

## 判断の基準にするもの

- スキルの期待する振る舞いの根拠は `evals/tasks/*.yaml` の rubric に。本文との両者の対応を確認する。
- 新しいスキルや評価データを置くときの形は、既存の `<skill>/SKILL.md` と `<skill>/evals/` に合わせる。

## 責務の境界

- `<skill>/SKILL.md` は executor に渡す指示。スキルの内容はここに置き、評価ロジックは持ち込まない。
- `<skill>/evals/eval.yaml` はモデル・grader・対象タスクの設定を、`<skill>/evals/tasks/*.yaml` は個別シナリオ（入力・期待・grader）を担う。
- `README.md` はリポジトリの利用者向け説明。スキルや評価の詳細をここに複製しない。
