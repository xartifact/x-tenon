import { bundle } from "../links/pack";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { prompt, hashes, fullGrammar } from "./trial";
import {
  candidateGrammar,
  full,
} from "../../../architecture/program/comparisons";
import { root } from "../../../architecture/program/conformance/tasks";
import { checkFiles } from "../../../architecture/program/frontend/check";
import { run } from "../../../architecture/program/run";
const dir = Bun.argv[2];
assert.ok(full);
assert.equal(
  candidateGrammar(readFileSync(join(root, "grammar.ebnf"), "utf8")),
  fullGrammar,
);
const cmd = (...args: string[]) =>
  Bun.spawnSync(args, { cwd: dir, timeout: 15000 });
const write = (text: string) => writeFileSync(join(dir, "p.ten"), text);
function native(text: string, variant: string) {
  write(text);
  const gen = cmd("./gen-" + variant, "p.ten");
  if (gen.exitCode !== 0) {
    assert.equal(gen.stdout.length, 0);
    return { reject: gen.exitCode };
  }
  writeFileSync(join(dir, "test.c"), gen.stdout);
  const cc = cmd("clang", "-std=c11", "-O1", "test.c", "-o", "test");
  assert.equal(cc.exitCode, 0, cc.stderr.toString().slice(0, 400));
  const result = cmd("./test");
  return {
    exit: result.exitCode,
    out: result.stdout.toString(),
    err: result.stderr.toString(),
  };
}
const ops = ["==", "!=", "<", ">", "<=", ">="];
const values = [0n, 1n, 2n ** 63n, 2n ** 64n - 1n];
let count = 0;
for (const a of values)
  for (const b of values)
    for (const [i, op] of ops.entries()) {
      const yes = [a === b, a !== b, a < b, a > b, a <= b, a >= b][i];
      const text = "module app pub fn start()->Bool{return " + a + op + b + "}";
      assert.equal(checkFiles({ app: text }).status, "ok", text);
      const ts = run({ app: text }, "app.start");
      assert.ok(ts.ok && ts.value === yes, JSON.stringify(ts));
      count++;
    }
const unit = (expr: string) =>
  "module app pub fn start()->U64{if " + expr + "{return 1}return 0}";
for (const expr of [
  "true>=false",
  "1<=false",
  "1>=2>3",
  "1 < = 2",
  "3 > = 1",
  "1>",
  "1<=2==true",
]) {
  const text = unit(expr);
  assert.notEqual(checkFiles({ app: text }).status, "ok", text);
  write(text);
  const r = cmd("./full", "check", "p.ten");
  assert.notEqual(r.exitCode, 0, text);
  const e = JSON.parse(r.stdout.toString()).error;
  writeFileSync(join(dir, "frame"), bundle([Buffer.from(text)]).bytes);
  const check = cmd("./scalars", "frame");
  assert.ok(check.exitCode !== 0 && check.stdout.length >= 17);
  const diag = check.stdout.subarray(-17);
  const ts = checkFiles({ app: text }).error!;
  assert.deepEqual([diag[0],diag.readUInt32LE(5),ts.code,ts.column! - 1],[e.code==="type"?13:1,e.span.start,e.code,e.span.start]);
  console.log(
    JSON.stringify({
      expr,
      rust: [e.code, e.span.start],
      tenon: [diag[0], diag.readUInt32LE(5)],
      ts: [ts.code, ts.column === undefined ? null : ts.column - 1],
    }),
  );
  assert.ok("reject" in native(text, "full"), expr);
}
for (const expr of ["3>=2", "1+2<=4-1", "9>3", "true!=false", "true==true"]) {
  const text = unit(expr);
  assert.equal(checkFiles({ app: text }).status, "ok", text);
  assert.equal(native(text, "full").exit, 1);
  if (!expr.startsWith("true")) assert.ok("reject" in native(text, "base"));
}
let body = "",
  trace = "";
for (const a of values)
  for (const b of values)
    for (const [i, op] of ops.entries()) {
      body += "show(left(" + a + ")" + op + "right(" + b + "))\n";
      trace +=
        "LR" + Number([a === b, a !== b, a < b, a > b, a <= b, a >= b][i]);
    }
const helper =
  'module app fn left(n: U64)->U64{val s="L" stdout(s) return n} fn right(n: U64)->U64{val s="R" stdout(s) return n} fn show(x: Bool){if x {val s="1" stdout(s)}else{val s="0" stdout(s)}} pub fn start()->U64{';
const text = helper + body + "return 0}";
assert.deepEqual(native(text, "full"), { exit: 0, out: trace, err: "" });
assert.equal(
  cmd("./full", "build", "p.ten", "--entry", "app.start", "-o", "seed")
    .exitCode,
  0,
);
assert.equal(cmd("./seed").stdout.toString(), trace);
for (const op of ops.slice(3)) {
  const r = native(
    helper + "show(left(18446744073709551615)+1" + op + "right(0)) return 0}",
    "full",
  );
  assert.equal(r.out, "L");
  assert.equal(r.exit, 70);
}
console.log(JSON.stringify({ count, negative: 7, overflow: 3 }));
const raw = readFileSync(join(import.meta.dir, "raw.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
assert.equal(raw.length, 12);
const seen = new Set();
for (const r of raw) {
  assert.deepEqual(
    [r.hashes, r.prompt, r.provider, r.model, r.thinking, r.loaded],
    [hashes, prompt(r.task, r.full), "x-herald", "Small", "high", true],
  );
  seen.add([r.task, r.trial, r.full].join());
  const body = JSON.parse(r.answer).body;
  assert.ok(!/["/]|\b(fn|while)\b|\w+\s*\(/.test(body));
  let cases = "",
    n = 0;
  for (const a of values)
    for (const b of values)
      for (const c of values) {
        const ans =
          r.task === 0
            ? BigInt(a + b <= c)
            : [a, b, c].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))[1];
        cases +=
          "if solve(" +
          [a, b, c].join(",") +
          ")!=" +
          ans +
          " {return " +
          ++n +
          "}\n";
      }
  const src =
    "module app fn solve(a: U64,b: U64,c: U64)->U64{" +
    body +
    "}pub fn start()->U64{" +
    cases +
    "return 0}";
  const grade = (variant: string) => {
    const res = native(src, variant);
    return res.reject
      ? "reject-" + res.reject
      : res.exit === 0
        ? "ok"
        : "case-" + res.exit;
  };
  console.log(
    JSON.stringify({
      task: r.task,
      trial: r.trial,
      full: r.full,
      cases: n,
      base: grade("base"),
      candidate: grade("full"),
    }),
  );
}
assert.equal(seen.size, 12);
