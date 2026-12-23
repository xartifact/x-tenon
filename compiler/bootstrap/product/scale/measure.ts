import { graph, Lab } from "./graphs";
import { original, files } from "../behavior/probes";
import {
  mkdirSync,
  rmSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
// Set before measurement. Descriptive threshold only, never a runtime default.
export const material = { ratio: 0.9, winRate: 0.8 };
const smoke = Bun.argv.includes("--smoke");
const permutations = ["omh", "ohm", "moh", "mho", "hom", "hmo"];
const log = (x: unknown) => console.log(JSON.stringify(x));
function closure(total: number, n: number, shared: boolean, series: string) {
  const l = new Lab();
  try {
    const g = graph(total, shared);
    const at = g.position((total + 1) / (n + 1) - 1);
    const warm = l.cache,
      empty = join(l.dir, "miss");
    l.put(g.src);
    const seed = l.preview(at, "packed");
    assert.equal(seed.proof.facts.functions, n);
    for (let i = 0; i < (smoke ? 1 : total > 255 ? 6 : 12); i++) {
      l.put(g.src + "// revision " + i + "\n");
      // Leave an earlier valid version in the miss slot, then change a leaf.
      // Both timed cache modes see the exact same current input.
      mkdirSync(empty, { mode: 0o700 });
      l.cache = empty;
      l.put(g.src.replace("return x + 1}", "return x + " + (i + 2) + "}"));
      l.preview(at, "packed");
      l.put(g.src + "// revision " + i + "\n");
      const result: any = {
        series,
        total,
        n,
        shared,
        i,
        order: permutations[i % 6],
      };
      let reference;
      for (const mode of result.order) {
        l.cache = mode === "m" ? empty : warm;
        const r = l.preview(at, mode === "o" ? "off" : "packed");
        if (mode !== "o") assert.equal(r.reuse.functions, mode === "h" ? n : 0);
        reference ??= r.plan;
        assert.deepEqual(r.plan, reference);
        result[mode] = r.ms;
      }
      log(result);
      rmSync(empty, { recursive: true });
    }
  } finally {
    l.close();
  }
}
function queries(real: boolean) {
  const l = new Lab();
  try {
    const g = graph(255, true);
    l.put(g.src);
    if (real)
      original.forEach((s, i) => writeFileSync(join(l.dir, files[i]), s));
    const cmd = [
      "query",
      ...(real ? files : ["src"]),
      "--entry",
      real ? "emit.start" : "lab.start",
    ];
    const points = real
      ? original.flatMap((s, i) =>
          Array.from(s.matchAll(/^(?:pub )?fn ([a-zA-Z0-9_]+)\(/gm), (m) => [
            "--at",
            files[i],
            String(
              Buffer.byteLength(s.slice(0, m.index)) +
                m[0].indexOf(" " + m[1] + "(") +
                1,
            ),
          ]),
        )
      : Array.from({ length: 255 }, (_, i) => ["--at", "src", g.position(i)]);
    const chosen = Array.from(
      { length: 16 },
      (_, i) => points[Math.floor((i * points.length) / 16)],
    );
    for (const count of [2, 4, 8, 16]) {
      const args = chosen.slice(0, count);
      for (let i = 0; i < (smoke ? 1 : 6); i++) {
        let one = 0,
          many = 0,
          singles: any[] = [],
          batch: any;
        for (const method of i % 2 ? "bs" : "sb") {
          if (method === "s") {
            for (const a of args) {
              const r = l.run([...cmd, ...a]);
              one += r.ms;
              singles.push(r.out);
            }
          } else {
            const r = l.run([...cmd, ...args.flat()]);
            many = r.ms;
            batch = r.out;
          }
        }
        assert.ok(singles.every((x) => x.snapshot === batch.snapshot));
        assert.deepEqual(
          singles.map((x) => x.symbol),
          batch.symbols,
        );
        log({ series: "query", real, count, i, one: +one.toFixed(3), many });
      }
    }
  } finally {
    l.close();
  }
}
function storage() {
  const l = new Lab();
  try {
    const g = graph(127, true);
    l.put(g.src);
    const dirs = [l.cache, join(l.dir, "packed")];
    mkdirSync(dirs[1], { mode: 0o700 });
    for (let i = 0; i < 64; i++) {
      const at = g.position(63 + i);
      const times: any = { series: "store", n: i + 1 };
      let ref;
      for (const j of i % 2 ? [0, 1] : [1, 0]) {
        l.cache = dirs[j];
        const mode = j ? "packed" : "1";
        const miss = l.preview(at, mode);
        const hit = l.preview(at, mode);
        assert.equal(miss.reuse.functions, 0);
        assert.equal(hit.reuse.functions, 1);
        ref ??= hit.plan;
        assert.deepEqual(hit.plan, ref);
        assert.deepEqual(miss.plan, ref);
        const stats = readdirSync(l.cache).map((f) =>
          statSync(join(l.cache, f)),
        );
        times[j ? "packed" : "loose"] = {
          miss: miss.ms,
          hit: hit.ms,
          files: stats.length,
          bytes: stats.reduce((n, x) => n + x.size, 0),
          allocated: stats.reduce((n, x) => n + x.blocks * 512, 0),
        };
      }
      log(times);
    }
    // A warm read for every root checks that merges retained earlier records.
    for (let i = 0; i < 64; i++) {
      l.cache = dirs[1];
      assert.equal(l.preview(g.position(63 + i), "packed").reuse.functions, 1);
    }
  } finally {
    l.close();
  }
}
if (import.meta.main) {
  for (const n of smoke ? [1, 15] : [1, 7, 15, 31, 63, 127, 255, 511, 1023])
    for (const shared of n === 1 ? [false] : [true, false])
      closure(n, n, shared, "grow");
  for (const n of smoke ? [1, 15] : [1, 15, 63, 255])
    closure(smoke ? 63 : 1023, n, false, "fixed");
  queries(false);
  queries(true);
  storage();
}
