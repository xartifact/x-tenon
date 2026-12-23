import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2]),
  dir = mkdtempSync(join(tmpdir(), "stable-"));
const files =
  "lexer header names tree expr exports blocks bindings links scalars emit".split(
    " ",
  );
const texts = files.map((x) =>
  readFileSync(
    "bootstrap/" + (x === "lexer" ? "" : x + "/") + x + ".ten",
    "utf8",
  ),
);
const run = (args: string[], cached = false) =>
  Bun.spawnSync([cli, ...args], {
    cwd: dir,
    env: {
      PATH: "",
      TENON_TRACE: "1",
      TENON_INCREMENTAL: "1",
      TENON_CACHE: cached ? dir : "",
    },
  });
function test(label: string, inputs: string[], reuse: string, entry = "emit") {
  const args = ["emit", ...inputs, "--entry", entry + ".start", "-o"];
  const warm = run([...args, "warm.c"], true);
  assert.equal(warm.exitCode, 0, warm.stderr.toString());
  assert.ok(
    warm.stderr.toString().includes("functions " + reuse + " reused"),
    warm.stderr.toString(),
  );
  const full = run([...args, "full.c"]);
  assert.equal(full.exitCode, 0, full.stderr.toString());
  const c = readFileSync(join(dir, "full.c"), "utf8");
  assert.equal(readFileSync(join(dir, "warm.c"), "utf8"), c);
  console.log(label, reuse);
  return c;
}
const put = (f: string, text: string) => writeFileSync(join(dir, f), text);
try {
  files.forEach((f, i) => put(f, texts[i]));
  const baseline = test("cold", files, "0/166");
  put("lexer", "// inserted before module\n" + texts[0]);
  assert.equal(test("prefix", files, "166/166"), baseline);
  put("lexer", texts[0].replace("b < 194", "b < 99"));
  test("width", files, "165/166");
  const extra = "fn inserted()->U64{return 8}\n";
  put(
    "lexer",
    texts[0]
      .replace("b < 194", "b < 99")
      .replace("pub fn valid", extra + "pub fn valid"),
  );
  test("insert", files, "166/167");
  put("lexer", texts[0].replace("b < 194", "b < 99") + extra);
  test("move", files, "167/167");
  test("reverse", files.toReversed(), "167/167");
  put("a", "module a pub fn b_c()->U64{return 17}");
  put("a_b", "module a_b pub fn c()->U64{return 25}");
  put(
    "main",
    "module main import a import a_b pub fn start()->U64{return a.b_c()+a_b.c()}",
  );
  const testFiles = ["a", "a_b", "main"];
  const symbols = test("underscore", testFiles, "0/3", "main");
  assert.ok(
    symbols.includes("ft0000001_a_b_c") && symbols.includes("ft0000003_a_b_c"),
  );
  const r = run(
    ["build", ...testFiles, "--entry", "main.start", "-o", "sum"],
    true,
  );
  assert.equal(r.exitCode, 0, r.stderr.toString());
  assert.equal(Bun.spawnSync([join(dir, "sum")]).exitCode, 42);
  put("a", "module a pub fn b_c()->U64{return 7}");
  test("different module length", testFiles, "2/3", "main");
  put(
    "main",
    "module main import a import a_b pub fn start()->U64{return a.b_c()+a_b.c()} fn later()->U64{return 1}",
  );
  test("append", testFiles, "3/4", "main");
  put("a", "module a pub fn b_c()->Bool{return true}");
  const bad = run(["check", ...testFiles, "--entry", "main.start"], true);
  assert.equal(bad.exitCode, 13, bad.stderr.toString());
} finally {
  rmSync(dir, { recursive: true, force: true });
}
