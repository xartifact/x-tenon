import { ask } from "../../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import {
  Lab,
  entry,
  original,
  names,
  files,
  tasks,
  mutate,
  alternate,
  hash,
} from "./probes";
const raw = join(import.meta.dir, "raw.jsonl"),
  live = Bun.argv.includes("--live");
const rows = existsSync(raw)
  ? readFileSync(raw, "utf8")
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x))
  : [];
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const lab = new Lab(),
  modes = ["text", "agent", "suggest"];
const limit = 90000;
function job(t: number, round: number, mode: string) {
  const src = mutate(t);
  lab.put(src);
  const args = mode === "text" ? [] : ["--format", "agent"];
  if (mode === "suggest") args.push("--suggest");
  const response = lab.compile("check", ...args);
  assert.equal(response.exitCode, tasks[t].code);
  let diagnostic = response.stderr.toString().trim();
  if (mode !== "text") {
    const r = JSON.parse(response.stdout.toString());
    assert.equal(r.report.error.code, "E" + tasks[t].code);
    if (mode === "suggest") assert.equal(r.suggestions.length, 1);
    // Paths, code, suggestion and evidence are shown; snapshot is a host precondition.
    assert.match(r.snapshot, /^[0-9a-f]{64}$/);
    delete r.snapshot;
    diagnostic = JSON.stringify(r);
  }
  const context = tasks
    .map(({ name }) => {
      const i = names.indexOf(name);
      return (
        files[i] +
        "\n" +
        src[i]
          .split("\n")
          .slice(0, 20)
          .map((line, k) => k + 1 + " " + line)
          .join("\n")
      );
    })
    .join("\n");
  const prompt = [
    spec,
    grammar,
    "A single line regressed in these four real Tenon compiler excerpts. Identify its file and line and restore the original with one minimal line replacement. Preserve indentation. All excerpts end after line 20. The header API includes next, matches, wordEnd and contains. No tools. Return only raw JSON with keys file (including .tenon), line (1-based integer), replacement (full line without its number).",
    context,
    diagnostic,
  ].join("\n");
  return { t, round, mode, prompt, diagnostic };
}
const jobs: ReturnType<typeof job>[] = [];
try {
  for (let round = 1; round <= 3; round++)
    for (let t = 0; t < tasks.length; t++)
      for (let m = 0; m < 3; m++)
        jobs.push(job(t, round, modes[(m + t + round) % 3]));
  const find = (j: (typeof jobs)[number]) =>
    rows.find((r) => r.t === j.t && r.mode === j.mode && r.round === j.round);
  if (live) {
    const pending = jobs.filter((j) => !find(j));
    async function sample() {
      while (pending.length) {
        const { t, round, mode, prompt, diagnostic } = pending.shift()!;
        const start = performance.now();
        let reply;
        try {
          reply = await ask(prompt, skillPath, limit);
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !error.message.startsWith("pi timed out after")
          )
            throw error;
          reply = { timeout: true, usage: null, answer: null };
        }
        const record = {
          t,
          round,
          mode,
          limit,
          revision,
          hash: hash(prompt),
          diagnostic,
          ms: Math.round(performance.now() - start),
          ...reply,
        };
        appendFileSync(raw, JSON.stringify(record) + "\n");
        rows.push(record);
        console.error(rows.length, t, round, mode, record.ms);
      }
    }
    await Promise.all([sample(), sample(), sample()]);
  }
  assert.equal(rows.length, jobs.length);
  lab.put(original);
  const base = lab.emit();
  assert.ok(base);
  const refs = {
    expr: lab.observe("expr"),
    exports: lab.observe("exports"),
    bindings: lab.observe("bindings"),
  };
  for (const j of jobs) {
    const { t, round, mode, prompt, diagnostic } = j,
      r = find(j);
    assert.equal(r.hash, hash(prompt));
    assert.deepEqual(r.revision, revision);
    assert.equal(r.diagnostic, diagnostic);
    assert.equal(r.limit, limit);
    let result = "timeout",
      behavior = "not-tested";
    const fence = r.answer
      ?.trim()
      .match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/);
    if (!r.timeout) {
      assert.deepEqual(
        [r.provider, r.model, r.thinking, r.loaded],
        ["x-herald", "Small", "high", true],
      );
      result = "format";
      let patch;
      try {
        patch = JSON.parse(fence?.[1] ?? r.answer);
      } catch {}
      const src = mutate(t);
      const i = files.indexOf(patch?.file);
      if (
        i >= 0 &&
        Number.isInteger(patch.line) &&
        patch.line >= 1 &&
        patch.line <= 20 &&
        typeof patch.replacement === "string" &&
        !/[\r\n]/.test(patch.replacement)
      ) {
        const lines = src[i].split("\n");
        lines[patch.line - 1] = patch.replacement;
        src[i] = lines.join("\n");
        lab.put(src);
        const generated = lab.emit();
        result =
          generated === null
            ? "rejected"
            : generated === base
              ? "identical"
              : "different";
        // No arbitrary model code is executed. Only allow reviewed fixtures
        // and lines differing from those fixtures by leading spaces.
        const trusted = [original, alternate()].some((set) =>
          src.every(
            (s, k) => s.replace(/^ +/gm, "") === set[k].replace(/^ +/gm, ""),
          ),
        );
        if (generated && trusted) {
          const key = entry(t),
            observed = lab.observe(key);
          behavior = observed.every((x, k) => x === refs[key][k])
            ? "matched"
            : "mismatch";
        }
      }
    } else {
      assert.ok(r.ms >= limit - 50);
      assert.equal(r.usage, null);
    }
    console.log(
      JSON.stringify({
        t,
        round,
        mode,
        result: fence ? "format" : result,
        behavior: fence ? "not-tested" : behavior,
        unfencedBehavior: behavior,
        ms: r.ms,
        input: r.usage?.input ?? null,
        output: r.usage?.output ?? null,
      }),
    );
  }
} finally {
  lab.close();
}
