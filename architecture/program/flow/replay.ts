import { strict as assert } from "node:assert";
import { tasks, prompt } from "./tasks";
import { check, run, type Graph } from "./check";
export function grade(i: number, answer: string) {
  const task = tasks[i] as Graph;
  const blocks = JSON.parse(answer);
  const keys = Object.keys(task.blocks);
  assert.deepEqual(Object.keys(blocks).sort(), [...keys].sort());
  const g: Graph = { ...task, blocks: Object.fromEntries(keys.map((k) => [k, blocks[k]])) };
  const verdict = check(g);
  assert(verdict.accepted, JSON.stringify(verdict.errors));
  for (const [b, ids] of Object.entries(task.blocks))
    for (const id of ids)
      if (![["u"], ["p", "t"], ["m"]][i].includes(id)) assert(g.blocks[b].includes(id));
  const outputs = [];
  const probe = (path: string[], reads: number[], events: string[]) => {
    const r = run(g, path);
    assert.deepEqual(r.reads, reads);
    assert.deepEqual(r.events, events);
    outputs.push(r);
  };
  if (i === 0) {
    assert(
      g.blocks.start.includes("u") && g.blocks.start.indexOf("v") < g.blocks.start.indexOf("w"),
    );
    assert.deepEqual(g.blocks.fail, ["y", "t"]);
    probe(["start", "fail", "err"], [1, 2], ["take a", "drop b"]);
    probe(["start", "pass", "join", "ok"], [1, 2], ["take b", "drop a"]);
  } else if (i === 1) {
    assert.deepEqual(g.blocks.body, ["p", "u", "v", "x"]);
    assert.deepEqual(g.blocks.finish, ["t", "s"]);
    for (const n of [1, 2, 17])
      probe(["start", ...Array(n).fill("body"), "finish", "ok"], Array(n).fill([1, 2]).flat(), [
        "take b",
        "take a",
      ]);
  } else {
    assert.deepEqual(g.blocks.start, ["l", "r", "x", "y"]);
    assert.deepEqual(g.blocks.done, ["m", "u", "t"]);
    probe(["start", "done", "ok"], [1], ["take a", "drop b"]);
    probe(["start", "fail", "err"], [], ["drop b", "drop a"]);
  }
  return { paths: outputs.length, passes: verdict.passes, accepted: true };
}
if (import.meta.main) {
  const rows = (await Bun.file(Bun.argv[2] ?? "flow/results.jsonl").text())
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
  assert.equal(rows.length, tasks.length);
  for (const [i, t] of tasks.entries()) {
    const row = rows.find((r) => r.id === t.id);
    assert(
      row &&
        row.provider === "x-herald" &&
        row.model === "Small" &&
        row.thinking === "high" &&
        row.loaded,
    );
    assert.equal(row.question, prompt(i));
    try {
      console.log(JSON.stringify({ id: t.id, ...grade(i, row.answer), usage: row.usage }));
    } catch (e) {
      console.log(JSON.stringify({ id: t.id, accepted: false, why: String(e) }));
      process.exitCode = 1;
    }
  }
}
