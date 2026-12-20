import { strict as assert } from "node:assert";
import { build } from "../views/model";
import { readModule } from "../parse";
import { tasks, prompt } from "./tasks";
import { feedback, decode } from "./feedback";
function shape(s: string) {
  const m = readModule(s, true, true, true),
    f = m.functions.get("run")!;
  assert(
    m.functions.size === 1 &&
      m.data.size === 0 &&
      m.name === "app" &&
      m.imports.size === 1 &&
      m.imports.has("lib"),
  );
  const { block, ...sig } = f;
  const key = (n: unknown) => JSON.stringify(n, (k, v) => (k === "at" ? undefined : v));
  return [key(sig), block.map(key).sort()];
}
export function grade(i: number, answer: string) {
  const { strict, patch } = decode(answer);
  assert.deepEqual(Object.keys(patch).sort(), i === 2 ? ["app"] : ["app", "lib"]);
  const files = { ...tasks[i].files, ...patch };
  const c = build(files, "paths");
  if (!c.accepted) return { strict, accepted: false, error: c.error };
  const expected =
    i === 0
      ? tasks[0].files.lib.replace("from p.head", "from p.tail")
      : i === 1
        ? tasks[1].files.lib.replace("from p {", "from (head: p.head | p.tail, tail: p.tail) {")
        : tasks[2].files.lib;
  const tokens = (s: string) => s.replace(/\/\/[^\n]*/g, "").match(/[a-zA-Z_]\w*|\d+|->|\S/g);
  assert.deepEqual(tokens(files.lib), tokens(expected));
  const app =
    i === 1
      ? tasks[1].files.app
          .replace("val part = q.tail", "val { tail } = q")
          .replace("byte(part", "byte(tail")
      : tasks[i].files.app;
  assert.deepEqual(shape(files.app), shape(app));
  if (i > 0) assert(/val\s*\{\s*tail\s*\}\s*=\s*q\b/.test(files.app));
  const ops = c.summaries.find((s) => s.fn === "app.run")!.ops;
  const pos = (s: string) => {
    const n = ops.indexOf(s);
    assert(n >= 0, s);
    return n;
  };
  assert(pos("drop b") < pos("drop a"));
  if (i !== 2) assert.equal(pos("drop b"), pos(i ? "loan q.tail read a" : "loan c read a") + 1);
  else assert(pos("drop b") > pos("use tail"));
  const outputs = [true, false].map((flag) => {
    const r = c.invoke("app.run", [flag]);
    assert.equal(r.stats.owners, 2);
    return Number(r.value);
  });
  assert.deepEqual(
    outputs,
    [
      [99, 99],
      [98, 98],
      [98, 119],
    ][i],
  );
  let probes = 0;
  for (const length of [4, 17, 4096, 1048576])
    for (const flag of [true, false]) {
      const h = new Uint8Array(length + 5).subarray(5),
        t = new Uint8Array(length + 7).subarray(7);
      h.fill(11);
      t.fill(97);
      const r = i ? c.invoke("lib.route", [h, t, flag]) : c.invoke("lib.cut", [h, t]);
      const v = r.value;
      assert(typeof v === "object");
      if ("head" in v) {
        assert(
          i > 0 && v.head.shares(flag ? h : t, 0) && v.tail.shares(i === 2 && !flag ? h : t, 0),
        );
        assert(v.head.length === length && v.tail.length === length);
      } else assert(!i && v.shares(t, 1) && v.length === 2);
      assert.equal(r.stats.owners, 0);
      probes++;
    }
  return { strict, accepted: true, outputs, probes };
}
if (import.meta.main) {
  const rows = (await Bun.file(Bun.argv[2] ?? "projections/results.jsonl").text())
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  assert(rows.every((r) => tasks.some((t) => t.id === r.id)));
  for (const [i, t] of tasks.entries()) {
    const history = rows.filter((r) => r.id === t.id);
    assert(history.length > 0 && history.length <= 3);
    let question = prompt(i);
    for (const [j, r] of history.entries()) {
      assert(
        question &&
          r.question === question &&
          r.provider === "x-herald" &&
          r.model === "Small" &&
          r.thinking === "high" &&
          r.loaded &&
          (r.round ?? 1) === j + 1,
      );
      const score = grade(i, r.answer);
      console.log(JSON.stringify({ id: t.id, round: j + 1, ...score, usage: r.usage }));
      question = feedback(i, r.answer);
    }
    assert.equal(question, "");
  }
}
