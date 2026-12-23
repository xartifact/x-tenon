// No model calls. Counterbalance all six permutations of off/miss/hit.
import { Lab, original, files } from "../behavior/probes";
import { join } from "node:path";
import { mkdirSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
const l = new Lab();
const perms = ["omh", "ohm", "moh", "mho", "hom", "hmo"];
const cmd = [l.cli, "refactor", ...files, "--entry", "emit.start"];
const targets = [
  [10, "offset"],
  [9, "slot"],
  [9, "frameAt"],
] as const;
const invoke = (m: string, t: number, seed = false) => {
  const [i, name] = targets[t];
  const at = Buffer.byteLength(original[i].split("fn " + name + "(")[0]) + 3;
  const args = [
    ...cmd,
    "--at",
    files[i],
    String(at),
    "--extract",
    "isolatedIndex",
  ];
  const env: any = { PATH: "" };
  if (m !== "o")
    Object.assign(env, { TENON_CACHE: join(l.dir, m), TENON_FACTS: "1" });
  const start = performance.now();
  const r = Bun.spawnSync(args, { cwd: l.dir, env, timeout: 10000 });
  const ms = performance.now() - start;
  assert.equal(r.exitCode, 0);
  const plan = JSON.parse(r.stdout.toString()).plan;
  const { reuse, ...proof } = plan.preservation;
  assert.equal(proof.verified, true);
  if (m !== "o") assert.equal(reuse.functions, m === "h" && !seed ? 1 : 0);
  return {
    ms: Math.round(ms * 100) / 100,
    semantic: JSON.stringify({ ...plan, preservation: proof }),
  };
};
try {
  l.put(original);
  mkdirSync(join(l.dir, "h"), { mode: 0o700 });
  for (let i = 0; i < 3; i++) {
    invoke("o", i);
    // Seed a different snapshot without counting it as an observation.
    invoke("h", i, true);
  }
  for (let i = 0; i < 36; i++) {
    const t = i % 3,
      order = perms[(Math.floor(i / 3) + t) % 6];
    const src = original.slice();
    src[0] += "\nfn localRevision()->U64{return " + (i + 1) + "}\n";
    l.put(src);
    const d = join(l.dir, "m");
    mkdirSync(d, { mode: 0o700 });
    const results: any = { i, t, order };
    let expected: string | undefined;
    for (const m of order) {
      const r = invoke(m, t);
      expected ??= r.semantic;
      assert.equal(r.semantic, expected);
      results[m] = r.ms;
    }
    console.log(JSON.stringify(results));
    rmSync(d, { recursive: true });
  }
} finally {
  l.close();
}
