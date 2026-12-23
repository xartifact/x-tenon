// Pair the native source cases with the independent S05 fixed-point model.
// The graph omits scalar bookkeeping and retains the zero-trip exit.
import { check, run, type Graph } from "../../architecture/program/flow/check";
import { compile } from "../../architecture/program/check";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "loop-ownership-"));
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
function invoke(body: string) {
  const source =
    'module m pub fn start()->U64{var a="A" val v=slice(a,0,1) var i=0 while i<3{val x=byte(v,0) ' +
    body +
    " i=i+1}return i}";
  writeFileSync(join(dir, "m.ten"), source);
  const p = Bun.spawnSync([cli, "check", "m.ten", "--format", "json"], {
    cwd: dir,
  });
  const report = JSON.parse(p.stdout.toString());
  assert.equal(
    p.exitCode,
    report.status === "ok" ? 0 : report.status === "invalid" ? 1 : 2,
  );
  return report;
}
try {
  for (const [action, body, code] of [
    ["write b", "", ""],
    ["take a", "release(take a)", "loop_move"],
    ["write a", "setByte(edit a,0,66)", "profile"],
  ]) {
    const g: Graph = {
      ops: { v: "read a 0 1", use: "use v", action },
      blocks: { entry: ["v"], body: ["use", "action"] },
      edges: { entry: ["body", "ok"], body: ["body", "ok"] },
    };
    const ref = check(g),
      native = invoke(body);
    assert.equal(ref.accepted, native.status === "ok");
    if (code) {
      assert(ref.errors.some((e) => e.code === "owner_conflict"));
      assert.equal(native.error.code, code);
      assert(native.error.related);
    } else
      assert.deepEqual(
        run(g, ["entry", "body", "body", "body", "ok"]).reads,
        [1, 1, 1],
      );
  }
  const s = compile({
    m: 'module m fn eat(x:take String){} fn main(){val x="x" while true{eat(take x)}}',
  });
  assert(!s.accepted && s.error.code === "loop_move");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
