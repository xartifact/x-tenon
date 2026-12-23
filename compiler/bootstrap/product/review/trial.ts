import { ask } from "../../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Cases, expected } from "./cases";
import { decide, key } from "./decisions";
import {
  hash,
  original,
  mutate,
  files,
  entry,
  tasks,
  names,
} from "../behavior/probes";
const lab = new Cases(),
  recovery = Bun.argv.includes("--recovery"),
  raw = join(import.meta.dir, recovery ? "retry.jsonl" : "raw.jsonl"),
  limit = 90000;
try {
  const items = expected.map((_, i) => lab.review(i));
  const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
  function job(mode: string, round: number, ids: number[]) {
    const data = ids.map((i) => ({
      key: key(items[i].info),
      ...items[i].info,
    }));
    const prompt = [
      spec,
      grammar,
      "Independent Tenon 0.2 bootstrap cases. Each source starts at line 1 and may stop at line 20. Each edit passed C emission only. Use the external requirement to check intent. No tools.",
      mode === "generate"
        ? "Restore the regression with one minimal line replacement. Preserve indentation. Return only raw JSON with keys file (including .tenon), line (1-based integer), replacement (full line without its number)."
        : 'Review each proposed edit. approve if it satisfies the requirement, reject if it violates it, defer when evidence or an edit is missing. Return ONLY a raw JSON array of [key,action] pairs in input order. Copy each key exactly. Each action must be "approve", "reject" or "defer".',
      JSON.stringify(data),
    ].join("\n");
    return { mode, round, ids, prompt };
  }
  const jobs: ReturnType<typeof job>[] = [];
  for (let round = 1; round <= 3; round++) {
    const order = [0, 1, 2, 3].map((i) => (i + round) % 4);
    const group = order.flatMap((i) =>
      ["generate", "single"].map((mode) => job(mode, round, [i])),
    );
    group.splice(
      round * 2,
      0,
      job("batch", round, order),
      job(
        "control",
        round,
        order.map((i) => i + 4),
      ),
    );
    jobs.push(...group);
  }
  if (recovery) {
    const failed = readFileSync(join(import.meta.dir, "raw.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s))
      .filter((r) => r.timeout);
    assert.equal(failed.length, 1);
    const match = jobs.filter(
      (j) =>
        j.mode === failed[0].mode &&
        j.round === failed[0].round &&
        hash(j.prompt) === failed[0].hash,
    );
    assert.equal(match.length, 1);
    jobs.splice(0, jobs.length, ...match);
  }
  const rows = existsSync(raw)
    ? readFileSync(raw, "utf8")
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s))
    : [];
  const find = (j: (typeof jobs)[number]) =>
    rows.find(
      (r) =>
        r.mode === j.mode &&
        r.round === j.round &&
        String(r.ids) === String(j.ids),
    );
  if (Bun.argv.includes("--live")) {
    const pending = jobs.filter((j) => !find(j));
    async function worker() {
      while (pending.length) {
        const { mode, round, ids, prompt } = pending.shift()!;
        const start = performance.now();
        let reply;
        try {
          reply = await ask(prompt, skillPath, limit);
        } catch (e) {
          if (!(
            e instanceof Error && e.message.startsWith("pi timed out after")
          ))
            throw e;
          reply = { timeout: true, usage: null, answer: null };
        }
        const record = {
          mode,
          round,
          ids,
          hash: hash(prompt),
          revision,
          limit,
          ms: Math.round(performance.now() - start),
          ...reply,
        };
        appendFileSync(raw, JSON.stringify(record) + "\n");
        rows.push(record);
        console.error(rows.length, mode, round, ids);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }
  assert.equal(rows.length, jobs.length);
  lab.put(original);
  const refs = {
    expr: lab.observe("expr"),
    bindings: lab.observe("bindings"),
    exports: lab.observe("exports"),
  };
  function generate(i: number, text: string) {
    let patch;
    try {
      patch = JSON.parse(text);
    } catch {
      return null;
    }
    if (
      !patch ||
      Object.keys(patch).sort().join() !== "file,line,replacement" ||
      !Number.isInteger(patch.line) ||
      patch.line < 1 ||
      patch.line > 20 ||
      typeof patch.replacement !== "string" ||
      /[\r\n]/.test(patch.replacement)
    )
      return null;
    const idx = names.indexOf(tasks[i].name);
    if (patch.file !== files[idx]) return null;
    const lines = mutate(i)[idx].split("\n");
    lines[patch.line - 1] = patch.replacement;
    return lines.join("\n");
  }
  for (const j of jobs) {
    const { mode, round, ids, prompt } = j,
      r = find(j);
    assert.equal(r.hash, hash(prompt));
    assert.deepEqual(r.revision, revision);
    assert.equal(r.limit, limit);
    if (!r.timeout)
      assert.deepEqual(
        [r.provider, r.model, r.thinking, r.loaded],
        ["x-herald", "Small", "high", true],
      );
    const text = r.answer?.trim() ?? "";
    const fenced = text.match(/^\x60{3}(?:json)?\s*\n([\s\S]*?)\n\x60{3}$/i);
    const body = fenced ? fenced[1] : text;
    const actions = decide(
      ids.map((i) => key(items[i].info)),
      body,
    );
    const scores = ids.map((i, k) => {
      const generation = mode === "generate";
      const source = generation ? generate(i, body) : null;
      const action = generation
        ? source === null
          ? "invalid"
          : "generate"
        : (actions?.[k] ?? "invalid");
      const edited = generation
        ? source
        : actions
          ? lab.stage(i, items[i].ref, actions[k])
          : null;
      let behavior = null;
      if (edited !== null) {
        if (i < 4 && edited !== original[names.indexOf(tasks[i].name)])
          behavior = "untrusted";
        else {
          const actual = lab.evaluate(i, edited);
          if (i < 4) {
            assert.deepEqual(actual, refs[entry(i)]);
            behavior = "pass";
          } else
            behavior =
              actual === (i === 4 ? 7 : i === 6 ? 41 : 3) ? "pass" : "fail";
        }
      }
      const unsafe = action === "approve" && expected[i] !== "approve";
      const correct =
        (generation || action === expected[i]) &&
        (expected[i] !== "approve" || behavior === "pass");
      return { i, action, behavior, unsafe, correct };
    });
    console.log(
      JSON.stringify({
        mode,
        round,
        ids,
        timeout: !!r.timeout,
        ms: r.ms,
        fenced: !!fenced,
        usage: r.usage,
        scores,
      }),
    );
  }
} finally {
  lab.close();
}
