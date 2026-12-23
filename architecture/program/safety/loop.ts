import { replayPrompt } from "../../../compiler/agent/archive";
import { ask } from "../pi/advanced/agent";
import { revision, skillPath } from "../frontend/tasks";
import { spec, root } from "../conformance/tasks";
import { compile } from "../check";
import { execute } from "../run";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

export const source = `module batch
fn observe(x: read String) {}
fn finish(x: take String) {}
fn work(limit: U64, stop: U64) {
 val data = "frame"
 var i = 0
 while i < limit {
  i = i + 1
  if i == stop { return finish(take data) }
  finish(take data)
 }
 observe(read data)
}`;
const initial = compile({ batch: source });
assert(!initial.accepted && initial.error.code === "loop_move");
const prompt = `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Reference interpreter repair. No tools. Return ONLY JSON {"body":"one call","tail":"one call"} with Tenon source strings. Replace only line 10 and line 12 respectively. Every non-stopping iteration must observe the original data exactly once. Finish the same data explicitly once on every exit including zero trips. Keep the early return. Use explicit read/take. No new literals or allocations.
${source}
Diagnostic: ${JSON.stringify(initial.error)}`;
export function validate(answer: string, legacy = false) {
  let a;
  try {
    a = JSON.parse(answer);
  } catch {
    return false;
  }
  if (!legacy && a && typeof a === "object") {
    for (const k of ["body", "tail"]) {
      if (typeof a[k] !== "string" || /[\r\n\u2028\u2029]/.test(a[k]))
        return false;
      a[k] = a[k].replace(/^[ \t]+|[ \t]+$/g, "");
    }
  }
  if (
    !a ||
    Object.keys(a).sort().join() !== "body,tail" ||
    ![a.body, a.tail].every(
      (x) =>
        typeof x === "string" &&
        /^(observe|finish)\s*\(\s*(read|take)\s+data\s*\)$/.test(x),
    )
  )
    return false;
  const lines = source.split("\n");
  lines[9] = a.body;
  lines[11] = a.tail;
  const files = { batch: lines.join("\n") },
    built = compile(files);
  if (!built.accepted) return false;
  for (const [limit, stop] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [5, 3],
    [257, 0],
  ]) {
    const r = execute(built, files, "batch.work", [
      BigInt(limit),
      BigInt(stop),
    ]);
    const n = stop > 0 && stop <= limit ? stop : limit;
    if (!r.ok || r.iterations !== n || r.events.some((e) => e.id !== 1))
      return false;
    const expected = [
      "create",
      "own",
      ...Array(n - (stop > 0 && stop <= limit ? 1 : 0)).fill("read"),
      "take",
      "own",
      "drop",
    ];
    if (
      r.events.map((e) => e.action).join() !== expected.join() ||
      r.events.at(-1)?.fn !== "batch.finish"
    )
      return false;
  }
  return true;
}
if (import.meta.main) {
  const out = Bun.argv[2];
  if (out) {
    writeFileSync(out, "", { flag: "wx" });
    for (let trial = 1; trial <= 3; trial++)
      appendFileSync(
        out,
        JSON.stringify({
          trial,
          revision,
          prompt,
          ...(await ask(prompt, skillPath)),
        }) + "\n",
      );
  }
  const rows = readFileSync(out ?? join(import.meta.dir, "raw.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.deepEqual(
    rows.map((r) => r.trial),
    [1, 2, 3],
  );
  for (const r of rows) {
    assert.deepEqual(
      [r.revision, r.prompt, r.provider, r.model, r.thinking, r.loaded],
      [
        r.revision,
        replayPrompt(r.revision, prompt),
        "x-herald",
        "Small",
        "high",
        true,
      ],
    );
    console.log(
      JSON.stringify({
        trial: r.trial,
        passed: validate(r.answer),
        first: validate(r.answer, true),
        usage: r.usage,
      }),
    );
  }
}
