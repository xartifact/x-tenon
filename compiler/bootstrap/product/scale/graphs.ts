import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

export function graph(n: number, shared: boolean, leaf = 1) {
  const nodes = [];
  let edges = 0;
  for (let i = 0; i < n; i++) {
    const children = [2 * i + 1, 2 * i + 2].filter((x) => x < n);
    // A third edge to the first node of the next layer. Do not add duplicates.
    const first = 2 ** (Math.floor(Math.log2(i + 1)) + 1) - 1;
    if (shared && children.length && first < children[0]) children.push(first);
    edges += children.length;
    const expr = children.length
      ? children.map((x) => "f" + x + "(x)").join(" + ")
      : "x + " + (i === n - 1 ? leaf : 1);
    nodes.push("fn f" + i + "(x: U64)->U64{return " + expr + "}");
  }
  const src =
    "module lab\npub fn start()->U64{return f0(1)}\n" + nodes.join("\n") + "\n";
  return {
    src,
    edges,
    position: (i: number) => String(src.indexOf("fn f" + i + "(") + 3),
  };
}
export class Lab {
  dir = mkdtempSync(join(tmpdir(), "scale-"));
  cli = resolve(Bun.argv[2]);
  cache = join(this.dir, "cache");
  constructor() {
    mkdirSync(this.cache, { mode: 0o700 });
  }
  close() {
    rmSync(this.dir, { recursive: true, force: true });
  }
  put(src: string) {
    writeFileSync(join(this.dir, "src"), src);
  }
  run(args: string[], mode = "off", expected = 0) {
    const env: Record<string, string> = { PATH: "", TENON_CACHE: this.cache };
    if (mode !== "off") env.TENON_FACTS = mode;
    const start = performance.now();
    const r = Bun.spawnSync([this.cli, ...args], {
      cwd: this.dir,
      env,
      timeout: 60000,
    });
    const ms = +(performance.now() - start).toFixed(3);
    assert.equal(
      r.exitCode,
      expected,
      r.stdout.toString().slice(0, 350) + r.stderr.toString().slice(0, 150),
    );
    return { ms, out: JSON.parse(r.stdout.toString()) };
  }
  preview(at: string, mode: string) {
    const { ms, out } = this.run(
      [
        "refactor",
        "src",
        "--entry",
        "lab.start",
        "--at",
        "src",
        at,
        "--extract",
        "helper",
      ],
      mode,
    );
    const { reuse, ...proof } = out.plan.preservation;
    assert.ok(proof.verified);
    assert.equal(Boolean(reuse), mode !== "off");
    return { ms, reuse, proof, plan: { ...out.plan, preservation: proof } };
  }
}
if (import.meta.main) {
  const l = new Lab();
  try {
    for (const n of Bun.argv.includes("--large")
      ? [4095]
      : [1, 15, 63, 255, 1023]) {
      for (const shared of n === 1 ? [false] : [false, true]) {
        const g = graph(n, shared),
          at = g.position(0);
        l.put(g.src);
        const cold = l.preview(at, "off"),
          miss = l.preview(at, "1");
        assert.equal(cold.proof.facts.functions, n);
        assert.equal(miss.reuse.functions, 0);
        assert.deepEqual(cold.plan, miss.plan);
        l.put(g.src + "// shifted snapshot\n");
        const hit = l.preview(at, "1");
        assert.equal(hit.reuse.functions, n);
        assert.deepEqual(hit.plan, l.preview(at, "off").plan);
        l.put(graph(n, shared, 2).src);
        assert.equal(l.preview(at, "1").reuse.functions, 0);
        console.log(
          JSON.stringify({
            n,
            shared,
            edges: g.edges,
            bytes: g.src.length,
            cold: cold.ms,
            miss: miss.ms,
            hit: hit.ms,
          }),
        );
      }
    }
  } finally {
    l.close();
  }
}
