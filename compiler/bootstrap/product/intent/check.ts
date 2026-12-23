import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Lab, original, files, hash } from "../behavior/probes";
import { apply, golden, pack } from "../cross/fixtures";
import { query } from "../cross/dev";
export function materialize(src: string[], plan: any) {
  const result = src.map((text, i) => {
    let bytes = Buffer.from(text),
      limit = bytes.length;
    for (const e of plan.edits.filter((e) => e.file === files[i]).reverse()) {
      assert.ok(e.start >= 0 && e.start < e.end && e.end <= limit);
      assert.equal(bytes.subarray(e.start, e.end).toString(), e.expected);
      bytes = Buffer.concat([
        bytes.subarray(0, e.start),
        Buffer.from(e.replacement),
        bytes.subarray(e.end),
      ]);
      limit = e.start;
    }
    return bytes.toString();
  });
  assert.equal(hash(pack(result)), plan.candidate);
  return result;
}
if (import.meta.main) {
  const l = new Lab();
  try {
    for (const t of [0, 1]) {
      const { sites, snapshot } = query(l, t);
      const args = [
        "--swap",
        t ? "5" : "3",
        t ? "6" : "4",
        "--expect-snapshot",
        snapshot,
      ];
      for (const site of [sites[0], sites.at(-1)]) {
        const r = l.compile(
          "refactor",
          "--at",
          site.file,
          String(site.byte),
          ...args,
        );
        assert.equal(r.exitCode, 0);
        const { plan } = JSON.parse(r.stdout.toString());
        assert.equal(plan.preservation.verified,true);
        assert.equal(plan.edits.length, sites.length * 2);
        assert.deepEqual(materialize(original, plan), apply(golden[t]));
      }
      console.log(
        t,
        "declaration and caller plans match",
        sites.length,
        "sites",
      );
    }
    const src = [
      "module lib pub fn calc(a: U64,b: U64)->U64{return a - b} fn taken()->U64{return 1}",
      'module app import lib pub fn start()->U64{val x="calc" return lib.calc(lib.calc(9,3),2)} // calc',
      "module unrelated pub fn calc()->U64{return 1}",
    ];
    l.put(src);
    const invoke = (...args: string[]) =>
      l.run(
        l.cli,
        "refactor",
        ...files.slice(0, 3),
        "--entry",
        "app.start",
        "--at",
        files[0],
        "18",
        ...args,
      );
    const r = invoke("--rename", "subtract");
    assert.equal(r.exitCode, 0, r.stdout.toString());
    const { plan } = JSON.parse(r.stdout.toString());
    assert.equal(plan.preservation.verified,true);
    assert.deepEqual(materialize(src, plan), [
      src[0].replace("calc", "subtract"),
      src[1].replaceAll("lib.calc", "lib.subtract"),
      src[2],
    ]);
    for (const name of ["taken", "start", "byte", "calc", "if", "a b", "42"])
      assert.equal(invoke("--rename", name).exitCode, 25, name);
    for (const args of [
      ["1", "2"],
      ["1", "1"],
      ["0", "2"],
      ["2", "1"],
      ["1", "3"],
    ])
      assert.equal(invoke("--swap", ...args).exitCode, 25);
    assert.equal(readFileSync(join(l.dir, files[0]), "utf8"), src[0]);
    const triple = [
      "module lib pub fn calc(a: U64, b: U64, c: U64)->U64{return a + b + c}",
      "module app import lib pub fn start()->U64{return lib.calc(3, // gap, )\n 4, 5)}",
      src[2],
    ];
    l.put(triple);
    const moved = invoke("--swap", "1", "3");
    assert.equal(moved.exitCode, 0, moved.stdout.toString());
    assert.equal(JSON.parse(moved.stdout.toString()).plan.preservation.verified,false);
    assert.deepEqual(
      materialize(triple, JSON.parse(moved.stdout.toString()).plan),
      [
        triple[0].replace("a: U64, b: U64, c: U64", "c: U64, b: U64, a: U64"),
        triple[1].replace("calc(3", "calc(5").replace("4, 5", "4, 3"),
        triple[2],
      ],
    );
    // A call between the two moved values also lies in the evaluation interval.
    l.put([
      triple[0],
      triple[1].replace("4, 5", "lib.calc(1,2,3), 5"),
      triple[2],
    ]);
    assert.equal(invoke("--swap", "1", "3").exitCode, 25);
    const old = JSON.parse(moved.stdout.toString()).snapshot;
    assert.equal(
      invoke("--swap", "1", "3", "--expect-snapshot", old).exitCode,
      22,
    );
    console.log(
      "nested rename, identity isolation, invalid swaps, collisions, evaluation guards passed",
    );
  } finally {
    l.close();
  }
}
