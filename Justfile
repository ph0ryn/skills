# 全スキルを静的検査する
lint:
    sukiruzu lint --all

# 全スキルに安全な修正と整形を適用する
fix:
    sukiruzu lint --all --fix

# 指定したスキルの評価シナリオを実行する
eval skill:
    sukiruzu eval run --skill {{quote(skill)}}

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
