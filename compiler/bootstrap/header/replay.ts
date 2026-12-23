import { prompt } from "./trial";
import { inspect } from "./inspect";
import { replayPrompt } from "../../agent/archive";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const dir = mkdtempSync(join(tmpdir(), "tenon-headers-"));
const read = (name: string) =>
  readFileSync(join(import.meta.dir, name), "utf8");
const code = read("header-2049.txt");
const begin = code.indexOf("{", code.indexOf("fn contains(")) + 1;
const end = code.indexOf("\n}", begin);
const cases = [
  ["module a", ""],
  ["module a", "abc"],
  ["module a", "a"],
  ["module a import foo", ""],
  ["module a import foo", "foo"],
  ["module a import foo", "food Foo foo_1"],
  ["module a import foo", "// foo"],
  ["module a import x", "// x\nxy x"],
  ["module a import x", "xx xX x_"],
  ["module a import x", "x // y"],
  ["module a import x", '"x"'],
  ["module a import lib import lib2", "lib2 lib"],
  ["module a import lib import lib2 import lib", "lib2 lib"],
  ["module a import lib // import xyz 🌲\nimport xyz", "xyz lib"],
  ["module a import x // x\r\nimport x", "x"],
  ["module a import a", ""],
  ["module import", ""],
  ["module a import fn", ""],
  ["module a import xy", "p\u3000xy"],
  ["module a import xy", "xy2 // xy\n"],
  ["module a import xy", "p,xy.z"],
  ["module a import xy", "𝄞 xy xy"],
  ["module a import item32", "item3 " + "a".repeat(300) + " item32"],
  [code, "lexer"],
];
function build(src: string, exe: string) {
  writeFileSync(join(dir, "header.ten"), src);
  const p = Bun.spawnSync(
    [
      cli,
      "build",
      "lexer.ten",
      "header.ten",
      "--entry",
      "header.start",
      "--profile",
      "release",
      "-o",
      exe,
    ],
    { cwd: dir, timeout: 20000 },
  );
  if (p.exitCode === 0) return null;
  assert.ok(p.exitCode === 1 || p.exitCode === 2, p.stdout.toString());
  return JSON.parse(p.stdout.toString()).error;
}
try {
  writeFileSync(join(dir, "lexer.ten"), read("../lexer.ten"));
  assert.equal(build(code, "reference"), null);
  const expected = cases.map(([source, inventory], i) => {
    const file = join(dir, String(i));
    writeFileSync(file, source);
    return inspect(join(dir, "reference"), file, inventory);
  });
  const rows = read("raw.jsonl")
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
  assert.deepEqual(
    rows.map((x) => x.trial),
    [1, 2, 3],
  );
  for (const row of rows) {
    assert.deepEqual(
      [row.provider, row.model, row.thinking, row.loaded, row.prompt],
      ["x-herald", "Small", "high", true, replayPrompt(row.revision, prompt)],
    );
    const { body } = JSON.parse(row.answer);
    assert.equal(typeof body, "string");
    assert(
      !/["/]|\b(fn|read|stdout|stderr|arg|emit|part|size|parse|reject|publish|setByte|release|start)\s*\(/.test(
        body,
      ),
    );
    let failure = build(
      code.slice(0, begin) + "\n" + body + code.slice(end),
      "candidate",
    );
    let passed = 0;
    for (const [i, [source, inventory]] of cases.entries()) {
      if (failure) break;
      const actual = inspect(
        join(dir, "candidate"),
        join(dir, String(i)),
        inventory,
      );
      if (isDeepStrictEqual(expected[i], actual)) passed++;
      else failure = { source, inventory, expected: expected[i], actual };
    }
    console.log(
      JSON.stringify({
        trial: row.trial,
        passed,
        total: cases.length,
        failure,
      }),
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
