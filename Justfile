skillcheck := "bun .tools/skillcheck/src/cli.ts"

# 評価に必要な依存をインストールする
setup:
    pnpm --dir .tools/skillcheck install --frozen-lockfile

# スキルを評価する: just eval <skill> [--task <id>] [--baseline]
eval skill *args:
    {{skillcheck}} {{skill}}/evals/eval.yaml {{args}}

# 評価を反復する: just iterate <skill> [--max <N>] [--task <id>]
iterate skill *args:
    {{skillcheck}} iterate {{skill}}/evals/eval.yaml {{args}}

# スキルを静的監査する: just audit [skill-dir ...] [--json]
audit *args:
    {{skillcheck}} audit {{args}}
