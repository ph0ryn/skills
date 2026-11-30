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

# スキルを指定ディレクトリへリンクする: just install [skills-dir] (既定: ~/.agents/skills)
install dir='~/.agents/skills':
    #!/usr/bin/env bash
    set -euo pipefail
    dest="{{dir}}"
    dest="${dest/#\~/$HOME}"
    mkdir -p "$dest"
    dest="$(cd "$dest" && pwd -P)"
    for skill in */SKILL.md; do
        name="${skill%/SKILL.md}"
        # ルート直下の . で始まらないフォルダだけを対象にする
        case "$name" in .*) continue ;; esac
        src="$(cd "$name" && pwd -P)"
        rel="$(bun -e 'const p = require("path"); console.log(p.relative(process.argv[1], process.argv[2]))' "$dest" "$src")"
        ln -sfn "$rel" "$dest/$(basename "$src")"
    done
