import { graph, Lab } from "./graphs";
import { files, original } from "../behavior/probes";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
const l = new Lab();
try {
  const g = graph(1023, true);
  l.put(g.src);
  const cmd = ["query", "src", "--entry", "lab.start"];
  const ats = Array.from({ length: 16 }, (_, i) => [
    "--at",
    "src",
    g.position((i * 61) % 1023),
  ]);
  const single = ats.map((a) => l.run([...cmd, ...a]).out);
  const repeated = Array.from({ length: 256 }, (_, i) => i % 16);
  const batch = l.run([...cmd, ...repeated.flatMap((i) => ats[i])]).out;
  assert.deepEqual(
    batch.symbols,
    repeated.map((i) => single[i].symbol),
  );
  assert.equal(batch.snapshot, single[0].snapshot);
  assert.ok(!batch.symbol);
  for (const pos of ["0", "999999999999999999999", "-2"]) {
    const bad = l.run([...cmd, ...ats[0], "--at", "src", pos], "off", 24);
    assert.ok(!bad.out.symbols && !bad.out.symbol);
  }
  l.run([...cmd, ...ats.flat(), "--expect-snapshot", "stale"], "off", 22);
  l.run(
    ["refactor", ...cmd.slice(1), ...ats[0], ...ats[1], "--extract", "helper"],
    "off",
    2,
  );
  l.run([...cmd, ...repeated.flatMap((i) => ats[i]), ...ats[0]], "off", 2);
  original.forEach((s, i) => writeFileSync(join(l.dir, files[i]), s));
  const real = ["query", ...files, "--entry", "emit.start"];
  const choices = [
    [4, "fn node("],
    [4, "fn append("],
    [6, "expr.node("],
    [6, "expr.append("],
    [10, "fn offset("],
    [9, "fn slot("],
  ] as const;
  const points = choices.map(([i, token]) => {
    const text = original[i];
    const p = text.indexOf(token);
    assert.ok(p >= 0);
    return [
      "--at",
      files[i],
      String(
        Buffer.byteLength(text.slice(0, p)) + (token.startsWith("fn ") ? 3 : 5),
      ),
    ];
  });
  const expected = points.map((p) => l.run([...real, ...p]).out.symbol);
  const actual = l.run([...real, ...points.flat()]).out;
  assert.deepEqual(actual.symbols, expected);
  assert.deepEqual(expected[0], expected[2]);
  assert.deepEqual(expected[1], expected[3]);
  console.log(
    "256 ordered queries on 1023 nodes, limits and stale rejection, six compiler locations equal single results",
  );
} finally {
  l.close();
}
