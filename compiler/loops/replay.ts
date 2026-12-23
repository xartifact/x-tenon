import { prompt, feedback } from "./trial";
import { replayPrompt } from "../agent/archive";
import { compile } from "../../architecture/program/check";
import { execute, run } from "../../architecture/program/run";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const dir = mkdtempSync(join(tmpdir(), "tenon-loops-"));
const binary = join(dir, "demo");
function build(text: string, trace = false, entry = "m.start") {
  writeFileSync(join(dir, "m.ten"), text);
  const r = Bun.spawnSync(
    [
      cli,
      "build",
      "m.ten",
      "--entry",
      entry,
      "-o",
      "demo",
      ...(Bun.argv[3] === "release" ? ["--profile", "release"] : []),
      ...(trace ? ["--trace-cleanup"] : []),
    ],
    { cwd: dir, timeout: 20000 },
  );
  assert.equal(r.exitCode, 0, r.stdout.toString() + r.stderr.toString());
}
function check(exit: number, stderr = "", ...args: string[]) {
  const p = Bun.spawnSync([binary, ...args], {
    cwd: dir,
    env: { PATH: "" },
    timeout: 3000,
  });
  assert.equal(p.exitCode, exit, JSON.stringify(args) + p.stderr.toString());
  assert.equal(p.stdout.length, 0);
  assert.equal(p.stderr.toString(), stderr);
}
const encode = (a: number, b: number) => String.fromCharCode(48 + a, 48 + b);
const input = "val a=arg(0) val n=byte(a,0)-48 val s=byte(a,1)-48";
function grade(answer: string) {
  const parsed = JSON.parse(answer);
  assert.deepEqual(Object.keys(parsed), ["body"]);
  const body = parsed.body;
  assert(typeof body === "string" && !/[^a-zA-Z_01 \n\r\t=+{}<\-]/.test(body));
  const files = {
    m: "module m fn count(limit:U64,stop:U64)->U64{" + body + "}",
  };
  const c = compile(files);
  assert(c.accepted);
  const fn = c.plan.functions.get("m.count")!.fn;
  function depth(stmts: typeof fn.block): number {
    return Math.max(
      0,
      ...stmts.map(
        (s) =>
          (s.kind === "while" ? 1 : 0) +
          Math.max(0, ...(s.arms ?? []).map((a) => depth(a.body))),
      ),
    );
  }
  const nested = depth(fn.block) >= 2;
  assert(nested);
  build(
    files.m +
      " pub fn start()->U64{" +
      input +
      " if n==70{return count(18446744073709551615,s)} return count(n,s)}",
  );
  let cases = 0;
  const failures = [];
  for (const [a, b] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [6, 2],
    [6, 6],
    [8, 9],
    [15, 0],
    [21, 21],
    [70, 4],
  ]) {
    const n = a === 70 ? 18446744073709551615n : BigInt(a);
    const expected =
      b > 0 && b <= a ? ((b - 1) * b) / 2 + b - 1 : (a * (a + 1)) / 2;
    const r = execute(c, files, "m.count", [n, BigInt(b)]);
    assert(r.ok);
    check(Number(r.value), "", encode(a, b));
    if (r.value !== String(expected))
      failures.push({
        limit: String(n),
        stop: b,
        expected,
        observed: Number(r.value),
      });
    cases++;
  }
  return { cases, failures, passed: !failures.length };
}
try {
  const sum = readFileSync(join(import.meta.dir, "sum.ten"), "utf8");
  build(
    sum.replace("return accumulate(10, 0)", input + " return accumulate(n,s)"),
    false,
    "sum.start",
  );
  for (const [a, b] of [
    [0, 0],
    [1, 0],
    [10, 0],
    [10, 4],
    [20, 0],
  ]) {
    const r = run({ sum: sum.replace("10, 0", a + ", " + b) }, "sum.start");
    assert.equal(r.value, String(b ? 6 : (a * (a + 1)) / 2));
    check(Number(r.value), "", encode(a, b));
  }
  check(72, "tenon: byte out of range\n", "1");
  const start = (body: string) => "module m pub fn start()->U64{" + body + "}";
  build(start("var flag=true var n=0 while flag{n=n+1 flag=false} return n"));
  check(1);
  build(
    start(
      'var i=0 while i<2 {i=i+1 val x="a" if i==1 {release(take x)} } return i',
    ),
    true,
  );
  check(2, "take x\ndrop x\n");
  build(
    start(
      'var i=0 val data="a" while i<3{val inner="x" i=i+1 if i==2 {return byte(inner,0)} } return byte(data,0)',
    ),
    true,
  );
  check(120, "drop inner\ndrop inner\ndrop data\n");
  for (const len of [1, 65]) {
    build(
      start(
        'var i=0 var total=0 while i<3 {var x="' +
          "A".repeat(len) +
          '" total=total+byte(x,0) setByte(edit x,0,0) i=i+1}return total',
      ),
    );
    check(195);
  }
  build(start("var i=0 while i<2000000 {var t=i i=t+1} return i-2000000"));
  check(0);
  build(start("var i=18446744073709551614 while true { i=i+1 } return i"));
  check(70, "tenon: U64 overflow\n");
  const rows = readFileSync(join(import.meta.dir, "raw.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.deepEqual(
    rows.map((r) => r.trial),
    [1, 2, 3],
  );
  const fixes = readFileSync(join(import.meta.dir, "repairs.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  const failed = [];
  for (const row of rows) {
    assert.deepEqual(
      [
        row.provider,
        row.model,
        row.thinking,
        row.loaded,
        row.revision,
        row.prompt,
      ],
      [
        "x-herald",
        "Small",
        "high",
        true,
        row.revision,
        replayPrompt(row.revision, prompt),
      ],
    );
    const result = grade(row.answer);
    console.log(
      JSON.stringify({ trial: row.trial, ...result, usage: row.usage }),
    );
    if (!result.passed) {
      failed.push(row.trial);
      const fix = fixes.find((f) => f.trial === row.trial);
      assert.deepEqual(
        [
          fix.provider,
          fix.model,
          fix.thinking,
          fix.loaded,
          fix.revision,
          fix.prompt,
        ],
        [
          "x-herald",
          "Small",
          "high",
          true,
          row.revision,
          replayPrompt(row.revision, feedback(row.answer, result.failures[0])),
        ],
      );
      console.log(
        JSON.stringify({
          trial: fix.trial,
          round: 2,
          ...grade(fix.answer),
          usage: fix.usage,
        }),
      );
    }
  }
  assert.deepEqual(
    fixes.map((f) => f.trial),
    failed,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
