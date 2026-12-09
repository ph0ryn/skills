import { afterEach, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = join(import.meta.dir, "cli.ts");
const temporaryDirs: string[] = [];
afterEach(async () => {
  for (const dir of temporaryDirs.splice(0)) {
    const target = await realpath(dir);
    expect(target.startsWith(join(await realpath(tmpdir()), "skillcheck-test-"))).toBe(true);
    await rm(target, { recursive: true });
  }
});

async function fixture(options: { mode?: string; timeout?: number; graders?: boolean; tools?: string[]; fireTimeout?: number } = {}) {
  const root = await mkdtemp(join(tmpdir(), "skillcheck-test-"));
  temporaryDirs.push(root);
  const bin = join(root, "bin");
  const skill = join(root, "demo");
  await mkdir(bin);
  await mkdir(join(skill, "evals", "tasks"), { recursive: true });
  await writeFile(join(skill, "SKILL.md"), "---\nname: demo\ndescription: Use when testing.\n---\nUNIQUE_SKILL\n");
  const evalPath = join(skill, "evals", "eval.yaml");
  await writeFile(evalPath, Bun.YAML.stringify({
    name: "demo-eval", skill: "demo",
    config: {
      model: "test/pi", trials_per_task: 2, timeout_seconds: options.timeout ?? 3,
      ...(options.tools ? { tools: options.tools } : {}),
      ...(options.fireTimeout !== undefined ? { skill_fire_timeout_seconds: options.fireTimeout } : {}),
    },
    tasks: ["tasks/*.yaml"],
    graders: options.graders === false ? [] : [
      { name: "self-report", type: "self-report", config: { require_all_phases_ok: true } },
      { name: "rubric", type: "llm", config: { rubric: "Return DELIVERABLE.", model: "test/judge" } },
    ],
  }));
  await writeFile(join(skill, "evals", "tasks", "scenario.yaml"), Bun.YAML.stringify({
    id: "scenario", name: "Scenario", inputs: { prompt: "SCENARIO_INPUT" },
    expected: { require_self_report: options.graders !== false },
  }));
  const output = "DELIVERABLE\n## Self-report\n### Phase trace\n- Understanding: OK\n- Planning: OK\n- Execution: OK\n- Formatting: OK\n### Unclear points\n(none)\n### Discretionary fill-ins\n(none)\n### Retries\n0\n";
  const judgeOutput = "PASS: yes\nSCORE: 100\nREASON: checked";
  const execUsage = { input: 100, output: 50, cacheRead: 0, cacheWrite: 0, reasoning: 0, totalTokens: 150, cost: { total: 0.0015 } };
  const judgeUsage = { input: 20, output: 10, cacheRead: 0, cacheWrite: 0, reasoning: 0, totalTokens: 30, cost: { total: 0.0003 } };
  await writeFile(join(bin, "pi"), `#!/usr/bin/env bun
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
const prompt = await Bun.stdin.text();
appendFileSync(process.env.CALLS, JSON.stringify({ args, prompt }) + "\\n");
if (process.env.FAKE_PI_MODE === "fail") { console.error("PI_FAILURE"); process.exit(7); }
if (process.env.FAKE_PI_MODE === "hang") { setInterval(() => {}, 1000); await new Promise(() => {}); }
if (process.env.FAKE_PI_MODE === "bad-json") { console.log("NOT_JSON"); process.exit(0); }
const judge = prompt.includes("## evaluated output");
if (!judge && process.env.FAKE_PI_MODE === "baseline-fail" && !args.includes("--skill")) { console.error("BASELINE_FAILURE"); process.exit(9); }
if (judge && process.env.FAKE_PI_MODE === "judge-fail") { console.error("JUDGE_FAILURE"); process.exit(8); }
const skillPath = args.includes("--skill") ? args[args.indexOf("--skill") + 1] : "";
if (process.env.FAKE_PI_MODE === "slow-fire") { await Bun.sleep(500); }
if (skillPath && process.env.FAKE_PI_MODE !== "no-skill-read") {
  console.log(JSON.stringify({ type: "tool_execution_start", toolCallId: "call_1", toolName: "read", args: { path: skillPath } }));
}
const text = judge ? ${JSON.stringify(judgeOutput)} : ${JSON.stringify(output)};
const usage = judge ? ${JSON.stringify(judgeUsage)} : ${JSON.stringify(execUsage)};
const message = { role: "assistant", content: [{ type: "text", text }], usage, stopReason: "stop" };
console.log(JSON.stringify({ type: "message_start", message: { ...message, content: [] } }));
console.log(JSON.stringify({ type: "message_end", message }));
console.log(JSON.stringify({ type: "agent_end", messages: [message] }));
`);
  await writeFile(join(bin, "claude"), "#!/bin/sh\necho 'Claude must not run' >&2\nexit 97\n");
  await chmod(join(bin, "pi"), 0o755);
  await chmod(join(bin, "claude"), 0o755);
  const callsPath = join(root, "calls.jsonl");
  const run = async (args: string[], cwd = root) => {
    const child = Bun.spawn([process.execPath, cli, ...args], {
      cwd, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CALLS: callsPath, FAKE_PI_MODE: options.mode ?? "pass" },
      stdout: "pipe", stderr: "pipe", timeout: 10000,
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ]);
    return { stdout, stderr, code };
  };
  return { root, skill, evalPath, callsPath, run };
}

test("Bun CLI uses isolated pi for execution and judging, preserves trials and baseline artifacts", async () => {
  const f = await fixture();
  const result = await f.run([f.evalPath, "--baseline"]);
  expect(result.code, result.stderr + result.stdout).toBe(0);
  const calls = (await readFile(f.callsPath, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  expect(calls).toHaveLength(8);
  for (const call of calls) {
    for (const flag of ["--print", "--mode", "json", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--no-prompt-templates", "--no-context-files", "--system-prompt"]) {
      expect(call.args).toContain(flag);
    }
    expect(call.args).not.toContain("--output-format");
    expect(call.args).not.toContain("--disable-slash-commands");
    expect(call.args[call.args.indexOf("--model") + 1]).toBe(call.prompt.includes("## evaluated output") ? "test/judge" : "test/pi");
  }
  const executions = calls.filter(call => !call.prompt.includes("## evaluated output"));
  // The skill is registered as a pi skill and advertised in the system prompt.
  // The executor decides whether to read it; the body never enters the user prompt.
  const skilled = executions.filter(call => call.args.includes("--skill"));
  expect(skilled).toHaveLength(2);
  for (const call of skilled) {
    expect(call.args[call.args.indexOf("--skill") + 1]).toBe(join(f.skill, "SKILL.md"));
    expect(call.args[call.args.indexOf("--tools") + 1]).toBe("read");
    expect(call.args[call.args.indexOf("--system-prompt") + 1]).toContain("<available_skills>");
    expect(call.args[call.args.indexOf("--system-prompt") + 1]).toContain("<location>" + join(f.skill, "SKILL.md") + "</location>");
    expect(call.prompt).not.toContain("/skill:");
    expect(call.prompt).not.toContain("UNIQUE_SKILL");
  }
  const baselines = executions.filter(call => !call.args.includes("--skill"));
  expect(baselines).toHaveLength(2);
  expect(baselines.every(call => !call.prompt.includes("/skill:"))).toBe(true);
  expect(baselines.every(call => !call.args[call.args.indexOf("--system-prompt") + 1].includes("<available_skills>"))).toBe(true);
  expect(executions.every(call => call.prompt.includes("SCENARIO_INPUT"))).toBe(true);
  const judgments = calls.filter(call => call.prompt.includes("## evaluated output"));
  for (const call of judgments) {
    expect(call.args).not.toContain("--skill");
    expect(call.prompt).toContain("SCENARIO_INPUT");
    expect(call.prompt).not.toContain("UNIQUE_SKILL");
  }
  const iteration = join(f.root, ".results", "demo", "iteration-1");
  const benchmark = JSON.parse(await readFile(join(iteration, "benchmark.json"), "utf8"));
  expect(benchmark.run_summary.with_skill.pass_rate.mean).toBe(1);
  expect(benchmark.run_summary.without_skill.pass_rate.mean).toBe(1);
  expect(benchmark.run_summary.with_skill.token_usage.total_tokens).toBe(300);
  expect(benchmark.run_summary.with_skill.token_usage.input).toBe(200);
  expect(benchmark.run_summary.with_skill.token_usage.output).toBe(100);
  expect(benchmark.skill_invocation).toMatchObject({ trials: 2, invoked: 2, rate: 1 });
  expect(typeof benchmark.skill_invocation.fire_ms_mean).toBe("number");
  expect(result.stdout).toContain("TOKENS: executor total=300");
  expect(result.stdout).toMatch(/Skill fired:\s+2\/2 trial\(s\)/);
  for (const config of ["with_skill", "without_skill"]) {
    expect(await readdir(join(iteration, "scenario", config))).toEqual(expect.arrayContaining(["output-trial-1.txt", "output-trial-2.txt", "timing.json", "grading.json"]));
    const timing = JSON.parse(await readFile(join(iteration, "scenario", config, "timing.json"), "utf8"));
    expect(timing.token_usage.total_tokens).toBe(300);
    expect(timing.trials[0].token_usage.total_tokens).toBe(150);
    expect(timing.skill_invoked).toMatchObject(
      config === "with_skill" ? { trials: 2, invoked: 2, rate: 1 } : { trials: 2, invoked: 0, rate: 0 },
    );
    if (config === "with_skill") {
      expect(typeof timing.skill_invoked.fire_ms_mean).toBe("number");
      expect(typeof timing.trials[0].skill_fire_ms).toBe("number");
    } else {
      expect(timing.skill_invoked.fire_ms_mean).toBe(null);
      expect(timing.trials[0].skill_fire_ms).toBe(null);
    }
    const grading = JSON.parse(await readFile(join(iteration, "scenario", config, "grading.json"), "utf8"));
    expect(grading.judge_token_usage.total_tokens).toBe(60);
  }
  const noMatch = await f.run([f.evalPath, "--task", "missing"]);
  expect(noMatch.code).toBe(2);
}, 15000);

test("a trial fails when the executor answers without loading the skill", async () => {
  const f = await fixture({ mode: "no-skill-read" });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stderr + result.stdout).toBe(1);
  expect(result.stdout).toContain("NOT fired");
  expect(result.stdout).toContain("_skill_not_fired");
  expect(result.stdout).toMatch(/Skill fired:\s+0\/2 trial\(s\)/);
  const iteration = join(f.root, ".results", "demo", "iteration-1");
  const timing = JSON.parse(await readFile(join(iteration, "scenario", "with_skill", "timing.json"), "utf8"));
  expect(timing.skill_invoked).toEqual({ trials: 2, invoked: 0, rate: 0, fire_ms_mean: null });
  expect(timing.trials.every((trial: { skill_invoked: boolean }) => trial.skill_invoked === false)).toBe(true);
  const benchmark = JSON.parse(await readFile(join(iteration, "benchmark.json"), "utf8"));
  expect(benchmark.skill_invocation.rate).toBe(0);
  expect(benchmark.run_summary.with_skill.pass_rate.mean).toBe(0);
});

test("the skill fire deadline aborts the trial before the answer completes", async () => {
  const f = await fixture({ mode: "slow-fire", fireTimeout: 0.1 });
  const result = await f.run([f.evalPath, "--baseline"]);
  expect(result.code, result.stderr + result.stdout).toBe(1);
  expect(result.stdout).toContain("skill was not loaded within 0.1s");
  const iteration = join(f.root, ".results", "demo", "iteration-1");
  // Baseline has no skill to fire, so the deadline must not apply to it.
  const baseline = JSON.parse(await readFile(join(iteration, "scenario", "without_skill", "timing.json"), "utf8"));
  expect(baseline.trials).toHaveLength(2);
  expect(baseline.skill_invoked).toEqual({ trials: 2, invoked: 0, rate: 0, fire_ms_mean: null });
});

test("the skill fire deadline is off unless configured", async () => {
  const f = await fixture({ mode: "slow-fire" });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stderr + result.stdout).toBe(0);
  expect(result.stdout).toMatch(/Skill fired:\s+2\/2 trial\(s\)/);
  const timing = JSON.parse(await readFile(join(f.root, ".results", "demo", "iteration-1", "scenario", "with_skill", "timing.json"), "utf8"));
  // Time-to-fire is recorded, so a deadline can be chosen from observed data.
  expect(timing.skill_invoked.fire_ms_mean).toBeGreaterThanOrEqual(400);
});

test("config.tools reaches the executor only; the judge and system prompt stay tool-free", async () => {
  const f = await fixture({ tools: ["read", "bash"] });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stderr + result.stdout).toBe(0);
  const calls = (await readFile(f.callsPath, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  const executions = calls.filter(call => !call.prompt.includes("## evaluated output"));
  const judgments = calls.filter(call => call.prompt.includes("## evaluated output"));
  expect(executions).toHaveLength(2);
  expect(judgments).toHaveLength(2);
  for (const call of executions) {
    expect(call.args).toContain("--tools");
    expect(call.args[call.args.indexOf("--tools") + 1]).toBe("read,bash");
    expect(call.args).not.toContain("--no-tools");
    expect(call.args[call.args.indexOf("--system-prompt") + 1]).toContain("allowlisted tool set");
  }
  for (const call of judgments) {
    expect(call.args).toContain("--no-tools");
    expect(call.args).not.toContain("--tools");
    expect(call.args[call.args.indexOf("--system-prompt") + 1]).toContain("blank-slate executor");
  }
});

test("invalid config.tools is rejected before pi runs", async () => {
  const f = await fixture({ tools: ["bash --evil", "-write"] });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stdout + result.stderr).not.toBe(0);
  expect(result.stderr + result.stdout).toContain("config.tools must be an array");
});

test("a skill pi would not load fails before any model call", async () => {
  const f = await fixture();
  await writeFile(join(f.skill, "SKILL.md"), "---\nname: demo\n---\nUNIQUE_SKILL\n");
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stdout + result.stderr).not.toBe(0);
  expect(result.stderr + result.stdout).toContain("frontmatter description");
  expect(await Bun.file(f.callsPath).exists()).toBe(false);
});

test("pi failures cannot pass an eval without explicit graders", async () => {
  const f = await fixture({ mode: "fail", graders: false });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stdout + result.stderr).toBe(1);
  expect(result.stdout).toContain("PI_FAILURE");
  expect(result.stdout).toContain("pi exit 7");
});

test("a malformed pi JSON stream fails instead of yielding an empty output", async () => {
  const f = await fixture({ mode: "bad-json", graders: false });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stdout + result.stderr).toBe(1);
  expect(result.stdout).toContain("non-JSON line");
});

test("pi is killed at timeout and produces a failed evaluation", async () => {
  const f = await fixture({ mode: "hang", timeout: 0.1, graders: false });
  const start = performance.now();
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stdout + result.stderr).toBe(1);
  expect(result.stdout).toContain("timed out");
  expect(performance.now() - start).toBeLessThan(5000);
});

test("LLM judge failures fail the CLI and are persisted", async () => {
  const f = await fixture({ mode: "judge-fail" });
  const result = await f.run([f.evalPath]);
  expect(result.code, result.stdout + result.stderr).toBe(1);
  expect(result.stdout).toContain("JUDGE_FAILURE");
});

test("audit validates real YAML and directory names and discovers root skills without APM", async () => {
  const f = await fixture();
  const good = await f.run(["audit"]);
  expect(good.code, good.stderr + good.stdout).toBe(0);
  expect(good.stdout).toContain("demo");
  await writeFile(join(f.skill, "SKILL.md"), "---\nname: other\ndescription: Use when testing.\n---\nBody\n");
  const mismatch = await f.run(["audit", f.skill, "--json"]);
  expect(mismatch.code).toBe(1);
  expect(mismatch.stdout).toContain("frontmatter-name-directory");
  await writeFile(join(f.skill, "SKILL.md"), "---\nname: demo\ndescription: invalid: YAML\n---\nBody\n");
  const malformed = await f.run(["audit", f.skill, "--json"]);
  expect(malformed.code).toBe(1);
  expect(malformed.stdout).toContain("invalid-frontmatter");
});

test("init scaffolds pi configuration and iterate persists and reloads its ledger", async () => {
  const f = await fixture();
  const initialized = await f.run(["init", "--force"], f.skill);
  expect(initialized.code, initialized.stderr).toBe(0);
  const template = await readFile(f.evalPath, "utf8");
  expect(template).not.toContain("claude");
  expect(template).not.toContain("executor:");
  // Restore the runnable fixture after inspecting the public init output.
  await writeFile(f.evalPath, Bun.YAML.stringify({ name: "demo-eval", skill: "demo", config: { model: "test/pi" }, tasks: ["tasks/scenario.yaml"] }));
  const iteration = await f.run(["iterate", f.evalPath, "--max", "2"]);
  expect(iteration.code, iteration.stdout + iteration.stderr).toBe(0);
  expect(iteration.stdout).toContain("CONVERGED");
  const ledgerPath = join(f.skill, "evals", "ledger.yaml");
  const ledger = Bun.YAML.parse(await readFile(ledgerPath, "utf8")) as { iterations: unknown[] };
  expect(ledger.iterations).toHaveLength(2);
  const resumed = await f.run(["iterate", f.evalPath, "--max", "1"]);
  expect(resumed.code, resumed.stderr).toBe(0);
  expect(resumed.stdout).toContain("resumed");
  const updated = Bun.YAML.parse(await readFile(ledgerPath, "utf8")) as { iterations: unknown[] };
  expect(updated.iterations).toHaveLength(3);
  await writeFile(ledgerPath, "invalid: [\n");
  const corrupted = await f.run(["iterate", f.evalPath, "--max", "1"]);
  expect(corrupted.code).not.toBe(0);
  expect(await readFile(ledgerPath, "utf8")).toBe("invalid: [\n");
}, 15000);

test("baseline and comparison commands propagate operational failures", async () => {
  const baseline = await fixture({ mode: "baseline-fail" });
  const baselineResult = await baseline.run([baseline.evalPath, "--baseline"]);
  expect(baselineResult.code).toBe(1);
  const f = await fixture({ mode: "judge-fail" });
  const comparison = await f.run(["compare", f.evalPath, "--models", "test/pi,test/other"]);
  expect(comparison.code).toBe(1);
  await mkdir(join(f.root, "candidate"));
  await writeFile(join(f.root, "candidate", "SKILL.md"), "CANDIDATE_SKILL");
  const variant = await f.run(["variant", f.evalPath, "--base", "demo", "--candidate", "candidate"]);
  expect(variant.code).toBe(1);
  expect(variant.stdout).not.toContain("Recommended:");
});

test("failed pi runs do not count as iteration convergence", async () => {
  const f = await fixture({ mode: "fail", graders: false });
  const result = await f.run(["iterate", f.evalPath, "--max", "2"]);
  expect(result.stdout).not.toContain("[CONVERGED]");
  expect(result.code).toBe(1);
});
