import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { Lab, files, original, hash } from "../behavior/probes";
import { query } from "../cross/dev";
import { apply, golden, pack } from "../cross/fixtures";
import { authorized } from "./policy";
const rows = readFileSync(
  join(import.meta.dir, "../intent/bound.jsonl"),
  "utf8",
)
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const intents = rows.filter((r) => r.id.endsWith("/intent"));
assert.equal(new Set(intents.map((r) => r.id)).size, 12);
assert.equal(rows.length, 21);
const base = new Lab();
base.put(original);
const reference = base.emit();
base.close();
assert.ok(reference);
let published = 0,
  deferred = 0;
for (const r of intents) {
  const t = Number(r.id[0]);
  if (t === 3) {
    assert.equal(r.answer.trim(), "DEFER");
    deferred++;
    continue;
  }
  const l = new Lab();
  try {
    const { sites, snapshot } = query(l, t === 1 ? 1 : 0);
    const { file, byte } = sites[0];
    const operation = ["SWAP 3 4", "SWAP 5 6", "RENAME appendRecord"][t];
    const src =
      t < 2
        ? apply(golden[t])
        : original.map((s, i) =>
            i === 4
              ? s.replace(/\bnode\(/g, "appendRecord(")
              : i === 6
                ? s.replaceAll("expr.node(", "expr.appendRecord(")
                : s,
          );
    // Host pins the compiler preview for its own authorized operation.
    // Expected source is used only for post-publication assertions.
    const [verb, ...params] = operation.split(" ");
    const preview = l.compile(
      "refactor",
      "--at",
      file,
      String(byte),
      "--expect-snapshot",
      snapshot,
      "--" + verb.toLowerCase(),
      ...params,
    );
    assert.equal(preview.exitCode, 0);
    const { candidate } = JSON.parse(preview.stdout.toString()).plan;

    const grant = {
      snapshot,
      file,
      byte,
      operation,
      candidate,
      destination: "new",
    };
    assert.equal(authorized(null, grant), null);
    for (const k of Object.keys(grant))
      assert.equal(authorized(grant, { ...grant, [k]: "changed" }), null);
    const flags = authorized(grant, { ...grant, operation: r.answer.trim() });
    assert.ok(flags);
    const result = l.compile("refactor", ...flags);
    assert.equal(result.exitCode, 0, result.stdout.toString());
    assert.equal(
      JSON.parse(result.stdout.toString()).plan.preservation.verified,
      true,
    );
    assert.equal(candidate, hash(pack(src)));
    const dir = join(l.dir, "new");
    assert.deepEqual(
      files.map((f) => readFileSync(join(dir, f), "utf8")),
      src,
    );
    if (!published)
      assert.notEqual(l.compile("refactor", ...flags).exitCode, 0);
    const build = Bun.spawnSync(
      [l.cli, "build", "--locked", "-o", "compiler"],
      { cwd: dir, env: { PATH: "" }, timeout: 10000 },
    );
    assert.equal(build.exitCode, 0);
    writeFileSync(join(l.dir, "base.pack"), pack(original));
    const out = l.run(join(dir, "compiler"), "base.pack", "emit");
    assert.equal(out.exitCode, 0);
    assert.equal(hash(out.stdout), reference);
    published++;
  } finally {
    l.close();
  }
}
assert.equal(published, 9);
assert.equal(deferred, 3);
function cost(list: any[]) {
  return [
    list.length,
    list.reduce(
      (n, r) =>
        n +
        r.usage.input +
        r.usage.output +
        r.usage.cacheRead +
        r.usage.cacheWrite,
      0,
    ),
  ];
}
for (const [name, filter] of [
  ["swaps", /^[01]/],
  ["all", /./],
] as const) {
  const group = rows.filter((r) => filter.test(r.id));
  console.log(
    name,
    "calls/tokens before",
    ...cost(group),
    "after",
    ...cost(group.filter((r) => r.id.endsWith("/intent"))),
  );
}
console.log(
  published,
  "locked builds regenerated identical C,",
  deferred,
  "deferred",
);
