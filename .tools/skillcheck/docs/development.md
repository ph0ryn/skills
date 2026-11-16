# skillcheck の開発手順

## 環境

Bun と pnpm を使う。依存は `pnpm install --frozen-lockfile` で入れる。実モデルの評価を走らせる場合だけ、PATH に `pi` を用意し provider に認証する。モデル ID は `pi --list-models` で確認し、`config.model` に明示する。モデルを呼ぶ評価には費用が発生する。

## コマンド

package.json の scripts が入口だ。

| コマンド | 用途 |
| --- | --- |
| `pnpm check` | typecheck、test、check:skills をまとめて実行する変更後のゲート |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | bun test。偽 pi を使うため認証不要 |
| `pnpm check:skills` | リポジトリ直下のスキルに audit を走らせる |
| `pnpm skillcheck <args>` | `bun src/cli.ts <args>` のショートカット |

## 変更の進め方

振る舞いを変えるときは、まず spec.md の該当条項を確認し、外から観測できる境界が失敗するシナリオを `src/cli.test.ts` に足す。次に `src/cli.ts` を直し、`pnpm check` が通るまで繰り返す。内部の関数呼び出しを固定するテストは避け、pi への引数や成果物、終了コードを見る。

実装の構造を変えた場合は architecture.md、検証すべき不変条件を変えた場合は verification.md、利用方法を変えた場合は README.md を更新する。仕様そのものを変えた場合は spec.md が正本になる。開発の前提が変わらない機能追加だけで AGENTS.md を書き換えない。

## 評価データを扱うとき

`skillcheck init` が生成する eval.yaml とシナリオは雛形だ。モデル、シナリオ、rubric のプレースホルダーは必ず書き換える。eval.yaml を実行するときの注意は README.md、`code` grader が JavaScript を実行する仕組みは architecture.md を参照する。results は `.results/` に溜まるので、リポジトリにはコミットしない。
