---
name: skillcheck-eval
description: Use only when explicitly asked to evaluate an agent skill, run skillcheck, design skill evaluation scenarios or graders, or interpret skillcheck trial results and convergence. Skip routine skill edits.
---

# skillcheck-eval

Use this guide with `empirical-prompt-tuning` for explicit skill evaluations. The [skillcheck CLI](https://github.com/ph0ryn/skillcheck) runs repeatable scenarios. The independent execution pass checks how the skill works for a user.

## Before running trials

1. Compare the description with the actual workflow. Identify what the user normally supplies and what the skill must obtain or decide.
2. Fix the scenarios and success criteria before editing. Mark critical requirements and reserve an unseen case for the final check. Include a typical request and a realistic failure mode.
3. Follow `empirical-prompt-tuning` for fresh executors, self-reports, independent scoring and the failure pattern ledger. Dispatch from a clean context. Record unavailable metrics as unavailable.
4. Separate reproducible checks from live dependencies. A captured response tests parsing. To check retrieval, give an independent executor just a public link and verify the result against the source. Keep fixture paths, network restrictions and grader conventions in the evaluation setup.

## Diagnose before editing

Compare the saved deliverable, self-report and grader evidence. Identify the first decision that went wrong. Check the ledger for prior attempts to address it.

- If the skill failed to load, inspect the trigger and whether the request belongs in scope.
- If the answer violates a requirement, name that requirement and fix the general decision rule. Change one theme at a time.
- If a grader rejects an acceptable answer, demonstrate the mismatch with both a valid example and a counterexample before changing the grader. Keep grading changes separate from prompt comparisons.
- If a tool or input was unavailable, report which part of the workflow remains untested. Avoid teaching the skill to expect the test setup.

### How the skill reaches the executor

`skillcheck` registers the target as a pi skill (`--skill <SKILL.md>`) with discovery off, advertises it in the system prompt as `<available_skills>`, and sends only the scenario as the prompt. The executor must call `read` on the skill file itself; the body is never pasted into the prompt and `/skill:` is not used. If a with-skill trial finishes turn 1 without loading the skill, pi is killed immediately and the trial fails as `_skill_not_fired` (graders are skipped). If a task sets `expected.max_tokens`, pi is also killed at the first turn boundary where cumulative `total_tokens` exceeds the limit (`_token_limit`). If `eval.yaml` defines a `regression` block, single runs automatically run `without_skill` and enforce the quality/efficiency gate (pass `--no-regression` to skip). Firing is recorded as `skill_invoked` per trial, `Skill fired: n/m` in the console, and `benchmark.json` → `skill_invocation`. When trials fail `_skill_not_fired`, fix the description or the scenario before touching the body — a non-fired run says nothing about instruction quality.

### Tool access

The executor starts with `read`. For a planning task, state which actions are unavailable and ask for a plan. A narrated plan cannot establish that execution works.

For a task that requires commands, `config.tools: [bash]` adds shell access to the executor. This grants the entire shell. The judge always runs with `--no-tools`. Use controlled inputs for repeatability and test the real integration separately.

## Grader selection

Choose checks for observable requirements. A scenario can combine several checks when each catches a different failure.

| Type | Use for | Check for |
| --- | --- | --- |
| `text` | Required literals such as a public option or error code | Valid spellings and false matches in unrelated text |
| `code` | Machine-checkable structure or bounds | Assumptions about optional formatting |
| `self-report` | Difficulties, retries and missing evidence | A confident executor can still give a wrong answer |
| `llm` | Meaning, completeness and judgment in context | Inconsistent verdicts or explanations across trials |

Only require exact wording when the user or interface requires it. Compare semantic judgments with the actual output, especially when graders disagree.

## Self-report — what to read for

Each trial appends a structured Self-report block. Read these fields:

- **Phase trace** — `Understanding / Planning / Execution / Formatting`. A "stuck" entry is a triage signal: was the prompt unclear, or is the skill missing instruction for that phase?
- **Unclear points** — most useful diagnostic. Each has `Issue / Cause / General Fix Rule`. The Rule is what you commit to the ledger.
- **Discretionary fill-ins** — places the executor improvised. Each one is a candidate for "the skill should specify this".
- **Retries** — should be 0 in a healthy run. > 0 = the skill required clarification mid-task.

Compare the actual deliverable with the rubric even when every phase is OK. If the verdict conflicts with its explanation, inspect the saved output and grading record before changing the skill.

## Ledger pattern (`<skill>/evals/ledger.yaml`)

One entry per iteration. Schema (working fields only):

```yaml
eval: <eval name>
skill: <skill name>
patterns:
  - rule: <unclear rule; matched case-insensitively>
    seen_in: [<iteration numbers>]
    representative_issue: <first issue for this rule>
iterations:
  - iter: <number>
    timestamp: <ISO timestamp>
    overall_pass_rate: <number>
    new_unclear_count: <number>
    reseen_count: <number>
    total_unclear: <number>
    new_rules: [...]
    reseen_rules: [...]
```

### Extracting a General Fix Rule

When you see an unclear-point, ask: *what class of mistake produced this?* Not "this exact thing went wrong" — *what shape of error would always produce this kind of failure?* The class-level rule is what generalizes; the trace is just the example.

```text
Issue:    "skill never told executor to stop when catalog has a fit"
Cause:    "When NOT to use" stated alternative but didn't enforce halt
General Fix Rule:
  Meta-skills that delegate to a sibling must add a mandatory
  pre-flight check that explicitly halts the workflow (not merely
  advises an alternative).
```

The rule is reusable across skills. Future evals that hit a similar shape should refer back to existing rules instead of re-discovering.

## Convergence

Keep the generated `evals/ledger.yaml` with the evaluation suite. Let `iterate` report its actual status (`CONVERGED`, `DIVERGENCE-SIGNAL`, or `CAPPED`). Report `CONVERGED` only when `iterate` records two consecutive iterations with `overall_pass_rate == 1` and `new_unclear_count == 0`. A failed grader resets the streak even when the executor reports no confusion.

- The ledger matches General Fix Rules after trimming and lowercasing. A repeated rule contributes to `reseen_count` and can still fail a grader that checks total unclear points.
- Check which tasks and prompt version the runs covered. A passing retry of one task establishes only that result. Keep earlier failures visible and distinguish sampling variation from a measured improvement.
- If the environment blocks a required action, make the scenario executable before attributing the failure to the skill. For recurring content errors, fix the instruction at the decision that produced the error.

## Test layout convention

In skillcheck, eval files live **inside the skill directory**, mirroring [agentskills.io's evaluating-skills layout](https://agentskills.io/skill-creation/evaluating-skills). This lets a single skill repo carry its own eval suite and ship as a self-contained unit:

```text
<skill>/                                # the target skill (distribution unit)
├── SKILL.md
└── evals/
    ├── eval.yaml                       # config + top-level graders + task glob
    ├── ledger.yaml                     # iter history (created on first `iterate` run)
    └── tasks/
        ├── scenario-typical.yaml       # median — passes at convergence
        └── scenario-edge.yaml          # known failure mode — exercises the rule
```

Workspace (per-iteration runs) lands outside the skill at `<workspace-root>/.results/<skill>/iteration-N/<task-id>/<with_skill|without_skill>/{output-trial-*.txt, timing.json, grading.json}` plus `benchmark.json`. `<workspace-root>` is the `.skillcheck.yaml` directory when present, otherwise the skill directory's parent. Add `.results/` to `.gitignore`.

`skillcheck init` scaffolds eval.yaml and the two task templates with TODO markers; ledger.yaml is generated when iteration starts.

The monorepo-legacy layout (`<repo-root>/evals/<skill>/eval.yaml` + `<repo-root>/<skill>/SKILL.md`) is still auto-detected, so old evals keep working; new ones should use skill-local.

## Running the loop

Set `config.model` to an available `provider/model-id` from `pi --list-models`. Check the scope and cost before running multiple trials.

```bash
# Scaffold the eval skeleton (run inside the skill's own dir).
bunx skillcheck init [--skill <name>] [--force]

# Single eval pass.
bunx skillcheck <skill>/evals/eval.yaml

# Single task.
bunx skillcheck <skill>/evals/eval.yaml --task <task-id>

# Single eval with baseline (with_skill vs without_skill, reports Delta).
bunx skillcheck <skill>/evals/eval.yaml --baseline

# Iteration loop (writes ledger.yaml and stops on convergence, divergence signal, or the iteration cap).
bunx skillcheck iterate <skill>/evals/eval.yaml --max 4

# Audit a skill directory (frontmatter, body length, When-NOT-to-use,
# suspicious scripts, LICENSE).
bunx skillcheck audit <skill>/ [--json]
```

The methodology lives in the `empirical-prompt-tuning` skill; the CLI itself reads only `SKILL.md` and the `evals/` YAML.

### `--baseline` — is the skill earning its keep?

`--baseline` runs every task twice per trial (with_skill and without_skill), then prints a Delta line and writes both configs into `iteration-N/<task-id>/`. This is the agentskills.io-style "does the skill body actually improve over a blank-slate model?" check. Skills that add tokens / latency without moving pass rate are visible here in a way they aren't in single-config runs.

Per-iteration cost depends on `config.model` and the number of scenarios/trials. Run iterations sequentially; do not launch parallel `skillcheck` processes against the same eval. Single-task runs (`--task <id>`) are useful for confirming a small change without re-running the whole suite.

### Reading token usage

Each run prints `TOKENS:` per task (executor input/output/total, judge total, combined cost). Files carry the same numbers: `timing.json` → `token_usage` and per-trial `token_usage` for the executor, `grading.json` → `judge_token_usage`, `benchmark.json` → `run_summary.<config>.token_usage` (plus `delta.total_tokens` / `delta.cost_usd` with `--baseline`). Compare costs on the same tasks and check whether the skill fired. Input tokens include tool results and other context. Report judge costs separately.

A single trial can expose a defect. Repeat trials before drawing conclusions about reliability. If failures persist, revisit the decision rule and the evaluation setup before adding instructions or graders.

## Reporting results

Give the prompt revision, executor model, scenarios, trial counts and any failure or rerun. Distinguish a single suite result from the latest result per task across revisions. Report CLI convergence separately from the independent hold-out and stability checks in `empirical-prompt-tuning`.
