import { strict as assert } from "node:assert";
import { compile, parseApp } from "./model";
import { tasks, prompt, first, nested, code } from "./tasks";
import { feedback, decode } from "./feedback";
function signature(src: string) {
  const m = parseApp(src),
    f = m.functions.get("run")!;
  const { block, ...fn } = f;
  return JSON.stringify(
    [
      m.name,
      [...m.imports.keys()],
      fn,
      [...m.data.values()].map((d) => [d.name, d.fields, [...(d.caseFields ?? [])]]),
    ],
    (k, v) => (k === "at" ? undefined : v),
  );
}
export function grade(i: number, answer: string) {
  const { strict, patch } = decode(answer);
  assert.deepEqual(Object.keys(patch), ["app"]);
  const files = { ...tasks[i].files, ...patch };
  const c = compile(files);
  if (!c.accepted) return { strict, accepted: false, error: c.error };
  const expected = [first, nested, code][i];
  assert.equal(signature(patch.app), signature(expected));
  const tokens = (s: string) => s.match(/"[^"]*"|[a-zA-Z_]\w*|\d+|=>|==|!=|->|\S/g)!.sort();
  assert.deepEqual(tokens(patch.app), tokens(expected));
  const outputs: string[] = [];
  const compare = (v: ReturnType<typeof c.invoke>, n: bigint, events: string[]) => {
    assert.equal(v.calls, i === 2 ? 0 : 1);
    assert.equal(v.value, n);
    assert.deepEqual(v.events, events);
    outputs.push(String(v.value));
  };
  if (i === 0) {
    const b = parseApp(patch.app).functions.get("run")!.block;
    assert.equal(b[3].kind, "call");
    assert.equal(b[4].kind, "if");
    compare(c.invoke(false), 98n, ["take b", "take a"]);
    compare(c.invoke(true), 0n, ["take b", "drop a"]);
  } else if (i === 1) {
    compare(c.invoke(false, false), 98n, ["take b", "take a"]);
    compare(c.invoke(true, false), 17n, ["take a", "drop b"]);
    for (const missing of [false, true])
      compare(c.invoke(missing, true), 91n, ["drop b", "drop a"]);
  } else {
    compare(c.invoke({ tag: "Empty" }), 0n, []);
    for (const tag of ["Hit", "Retry"])
      for (const payload of [0n, 17n, 18446744073709551615n])
        compare(c.invoke({ tag, payload }), payload, []);
  }
  if (i !== 2) {
    const trace = c.traces.find((t) => t.variant === "some")!.ops;
    assert(trace.indexOf("drop b") < trace.indexOf(i ? "use r.tail" : "use p.tail"));
    assert(trace.indexOf("drop a") > trace.indexOf(i ? "use r.tail" : "use p.tail"));
  }
  return { strict, accepted: true, outputs };
}
if (import.meta.main) {
  const rows = (await Bun.file(Bun.argv[2] ?? "narrowing/results.jsonl").text())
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
