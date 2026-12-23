import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
const dir = mkdtempSync(join(tmpdir(), "tenon-compare-"));
const cli = (mode: string) => resolve(Bun.argv[2], mode);
const ops = ["==", "!=", "<", ">", "<=", ">="];
const values = [0n, 1n, 1n << 63n, (1n << 64n) - 1n];
function invoke(cmd: string[], expected = 0) {
  const r = Bun.spawnSync(cmd, { cwd: dir, timeout: 15000 });
  assert.equal(
    r.exitCode,
    expected,
    r.stdout.toString().slice(0, 450) + r.stderr.toString().slice(0, 200),
  );
  return r;
}
function check(body: string, mode: string) {
  const src = "module demo fn f(){" + body + "}";
  writeFileSync(join(dir, "demo.ten"), src);
  const r = Bun.spawnSync([cli(mode), "check", "demo.ten"], { cwd: dir });
  return { src, ...JSON.parse(r.stdout.toString()) };
}
function build(body: string, profile: string) {
  writeFileSync(join(dir, "demo.ten"), "module demo\n" + body);
  invoke([
    cli("full"),
    "build",
    "demo.ten",
    "--entry",
    "demo.start",
    "--profile",
    profile,
    "-o",
    "run",
  ]);
}
try {
  for (const op of ops.slice(3)) {
    const body = "if 1" + op + "2 {}";
    const hint = check(body, "hints");
    assert.equal(
      hint.src.slice(hint.error.span.start, hint.error.span.end),
      op,
    );
    assert.ok(
      hint.error.message.includes("unsupported comparison " + op + "."),
    );
    assert.ok(check(body, "base").error);
    assert.equal(check(body, "full").status, "ok");
    for (const bad of [
      "true" + op + "false",
      "1" + op + "false",
      "1" + op + "none",
      "1" + op + "2<3",
      "1" + op + "2?:3",
      "1" + op,
      "1" + op[0] + " =2",
    ]) {
      assert.ok(check("if " + bad + " {}", "full").error, bad);
    }
  }
  for (const v of ["true==false", "true!=false", "2-1>=0+1", "1<=2"]) {
    assert.equal(check("if " + v + " {}", "full").status, "ok");
  }
  // Stage only the two experimental Tenon token tables. Keep the default sources intact.
  const files = [
    "lexer",
    "header/header",
    "names/names",
    "tree/tree",
    "expr/expr",
  ].map((n) => {
    const file = n.split("/").pop() + ".ten";
    const src = readFileSync(join(import.meta.dir, "..", n + ".ten"), "utf8")
      .replace(
        "    if a == 33",
        readFileSync(join(import.meta.dir, "pairs.inc"), "utf8") +
          "    if a == 33",
      )
      .replace(
        'val comparisons = "< == !="',
        'val comparisons = "< == != > <= >="',
      );
    writeFileSync(join(dir, file), src);
    return file;
  });
  const helper = `fn left(x: U64) -> U64 { val mark="L" stdout(mark) return x }
fn right(y: U64) -> U64 { val mark="R" stdout(mark) return y }
fn display(v: Bool) { if v { val yes="1" stdout(yes) } else { val no="0" stdout(no) } }`;
  for (const profile of ["debug", "release"]) {
    let tests = "",
      trace = "";
    for (const x of values)
      for (const y of values)
        for (const [i, op] of ops.entries()) {
          tests += "display(left(" + x + ")" + op + "right(" + y + "))\n";
          trace +=
            "LR" + Number([x === y, x !== y, x < y, x > y, x <= y, x >= y][i]);
        }
    build(helper + "\npub fn start()->U64 {" + tests + " return 0 }", profile);
    assert.equal(invoke([join(dir, "run")]).stdout.toString(), trace);
    for (const op of ops.slice(3)) {
      build(
        helper +
          "\npub fn start()->U64 {display(left(18446744073709551615)+1" +
          op +
          "right(1)) return 0}",
        profile,
      );
      const failed = invoke([join(dir, "run")], 70);
      assert.equal(failed.stdout.toString(), "L");
      assert.match(failed.stderr.toString(), /overflow/);
    }
    invoke([
      cli("full"),
      "build",
      ...files,
      "--entry",
      "expr.start",
      "--profile",
      profile,
      "-o",
      "expr",
    ]);
    for (const op of ops) {
      const text = "1+2" + op + "3-4";
      writeFileSync(join(dir, "input"), text);
      const data = invoke([join(dir, "expr"), "input", "0"]).stdout;
      assert.equal(data.readUInt32LE(1), text.length);
      assert.equal(data.length, 75);
      assert.equal(data[65], 6);
      assert.equal(data.readUInt32LE(67), 3);
      assert.equal(data.readUInt32LE(71), 3 + op.length);
    }
    writeFileSync(join(dir, "input"), "1>=2<=3");
    assert.equal(
      invoke([join(dir, "expr"), "input", "0"], 1).stdout.readUInt32LE(1),
      4,
    );
    console.log(
      profile,
      "96 comparisons, 3 overflow paths, 7 self-host parser probes",
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
