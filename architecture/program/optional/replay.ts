import { strict as assert } from "node:assert";
import { build } from "../views/model";
import { readModule } from "../parse";
import { tasks, prompt, run, simple, full, plain } from "./tasks";
import { bad, none } from "./types";
import { feedback, decode } from "./feedback";

function structure(src: string) {
  const m = readModule(src, true, true, true, true);
  const clean = (o: unknown) =>
    JSON.parse(JSON.stringify(o, (k, v) => (["at", "source"].includes(k) ? undefined : v)));
  return clean([m.name, [...m.imports.keys()], [...m.data.values()], [...m.functions.values()]]);
}
export function grade(i: number, answer: string) {
  const { strict, patch } = decode(answer);
  assert.deepEqual(Object.keys(patch).sort(), i === 2 ? ["app", "lib"] : ["app"]);
  const files = { ...tasks[i].files, ...patch };
  const c = build(files, "optional");
  if (!c.accepted) return { strict, accepted: false, error: c.error };
  assert.deepEqual(structure(files.lib), structure(i ? full : plain));
  assert.deepEqual(structure(files.app), structure(i ? run : simple));
  const outputs = [];
  for (const broken of i ? [false, true] : [false])
    for (const missing of [false, true]) {
      const r = c.invoke("app.run", i ? [missing, broken] : [missing]);
      assert.equal(r.value, broken ? bad : missing ? 76n : 98n);
      assert.equal(r.stats.owners, 3);
      assert.equal(r.stats.calls, 2);
      assert.equal(r.stats.fallbacks, !broken && missing ? 1 : 0);
      assert.equal(r.stats.slices, broken ? 0 : missing ? 1 : 2);
      assert.deepEqual(
        r.stats.events,
        broken ? ["drop backup", "drop b", "drop a"] : ["take b", "take backup", "take a"],
      );
      outputs.push(r.value === bad ? "Issue.Bad" : String(r.value));
    }
  let probes = 0;
  for (const n of [4, 17, 4096, 1048576]) {
    const x = new Uint8Array(n + 3).subarray(3),
      y = new Uint8Array(n + 7).subarray(7);
    for (const missing of [false, true]) {
      const r = c.invoke("lib.lookup", i ? [x, y, missing, false] : [x, y, missing]);
      assert.equal(r.stats.owners, 0);
      const v = r.value;
      if (missing) assert.equal(v, none);
      else {
        assert(typeof v === "object" && "head" in v);
        assert(
          v.head.shares(x, 0) && v.tail.shares(y, 1) && v.head.length === 2 && v.tail.length === 3,
        );
      }
      probes++;
    }
  }
  return { strict, accepted: true, outputs, probes };
}
if (import.meta.main) {
  const rows = (await Bun.file(Bun.argv[2] ?? "optional/results.jsonl").text())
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
