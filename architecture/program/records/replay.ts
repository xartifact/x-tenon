import { strict as assert } from "node:assert";
import { build } from "../views/model";
import { readModule } from "../parse";
import { tasks, prompt } from "./tasks";
export function grade(i: number, answer: string) {
  const patch = JSON.parse(answer);
  assert.deepEqual(Object.keys(patch).sort(), [["app", "lib"], ["lib"], ["app"]][i]);
  const files: Record<string, string> = { ...tasks[i].files, ...patch };
  for (const [name, source] of Object.entries(files))
    assert.equal(readModule(source, true, true).name, name);
  const c = build(files, "fields");
  if (!c.accepted) throw Error(JSON.stringify(c.error));
  const lib = readModule(files.lib, true, true),
    fn = lib.functions.get("make")!;
  assert(fn.pub && fn.out === "Pair" && lib.functions.size === 1 && lib.data.size === 1);
  assert.deepEqual(
    lib.data.get("Pair")!.fields.map((x) => x.name),
    ["head", "tail"],
  );
  assert.deepEqual(
    fn.params.map((p) => p.name),
    i ? ["x", "y", "flag"] : ["x", "y"],
  );
  assert.equal(fn.block.length, 1);
  const api = c.summaries.find((s) => s.fn === "lib.make")!;
  assert.deepEqual(api.fields, { head: [0], tail: i ? [0, 1] : [1] });
  assert.deepEqual(api.params, i ? ["Bytes", "Bytes", "Bool"] : ["Bytes", "Bytes"]);
  if (i) assert(/\bpick\s*\(/.test(files.lib));
  let probes = 0;
  for (const size of [4, 13, 4096, 1048576])
    for (const flag of [true, false]) {
      const a = new Uint8Array(size + 2).subarray(2),
        b = new Uint8Array(size + 7).subarray(7);
      a.fill(19);
      b.fill(83);
      const r = c.invoke("lib.make", i ? [a, b, flag] : [a, b]);
      const v = r.value;
      assert(typeof v === "object" && "head" in v);
      assert(
        v.head.shares(a, 0) &&
          v.head.length === 2 &&
          v.tail.shares(i && flag ? a : b, 1) &&
          v.tail.length === 3,
      );
      assert.equal(v.tail.byte(1n), i && flag ? 19n : 83n);
      assert.equal(r.stats.owners, 0);
      assert.equal(r.stats.slices, 2);
      probes++;
    }
  const outputs: string[] = [];
  if (i !== 1) {
    const canon = (s: string) => {
      const m = readModule(s, true, true);
      assert(m.functions.size === 1 && m.data.size === 0);
      const { block, ...sig } = m.functions.get("run")!;
      const key = (node: unknown) => JSON.stringify(node, (k, v) => (k === "at" ? undefined : v));
      return [key(sig), block.map(key).sort()];
    };
    assert.deepEqual(canon(files.app), canon(tasks[i].files.app!));
    const ops = c.summaries.find((s) => s.fn === "app.run")!.ops;
    assert(ops.indexOf("drop b") < ops.indexOf("drop a"));
    if (!i) assert.equal(ops.indexOf("drop b"), ops.indexOf("loan p.tail read a") + 1);
    for (const args of i ? [[true], [false]] : [[]]) {
      const r = c.invoke("app.run", args);
      assert.equal(r.stats.owners, 2);
      outputs.push(String(r.value));
    }
    assert.deepEqual(outputs, i ? ["121", "99"] : ["99"]);
  }
  return { fields: api.fields, probes, outputs };
}
if (import.meta.main) {
  const rows = (await Bun.file(Bun.argv[2] ?? "records/results.jsonl").text())
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  assert.equal(rows.length, tasks.length);
  for (const [i, t] of tasks.entries()) {
    const r = rows.find((x) => x.id === t.id);
    assert(
      r && r.provider === "x-herald" && r.model === "Small" && r.loaded && r.thinking === "high",
    );
    assert.equal(r.question, prompt(i));
    console.log(JSON.stringify({ id: t.id, ...grade(i, r.answer), usage: r.usage }));
  }
}
