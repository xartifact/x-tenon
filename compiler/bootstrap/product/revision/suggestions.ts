import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "fix-")),
  cli = resolve(Bun.argv[2]);
const names =
  "lexer header names tree expr exports blocks bindings links scalars emit".split(
    " ",
  );
const files = names.map((x) => x + ".tenon");
const originals = names.map((x) =>
  readFileSync(
    "bootstrap/" + (x === "lexer" ? x : x + "/" + x) + ".ten",
    "utf8",
  ),
);
const run = (...args: string[]) =>
  Bun.spawnSync([cli, ...args], { cwd: dir, env: { PATH: "" }, timeout: 8000 });
const put = (name: string, text: string | Buffer) =>
  writeFileSync(join(dir, name), text);
const read = (file: string) => readFileSync(join(dir, file));
const hash = (bytes: Buffer) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
const flags = ["--format", "agent", "--suggest"];
try {
  files.forEach((f, i) => put(f, originals[i]));
  const project = [...files, "--entry", "emit.start"];
  assert.equal(run("emit", ...project, "-o", "baseline").exitCode, 0);
  for (const [module, original, mutated, code] of [
    ["tree", "var n = value", "val n = value", 14],
    [
      "expr",
      "tree.put(edit out, cursor + 2, start)",
      "tree.put(out, cursor + 2, start)",
      18,
    ],
    ["header", "lexer.tokenEnd(list, i)", "lexer.tokenEnd(list)", 10],
    ["exports", "header.next(src, name)", "header.step(src, name)", 7],
    ["lexer", "var count = 1", "var count = true", 13],
    [
      "bindings",
      "val name = tree.get(table, i)",
      "val name = tree.get(table, index)",
      4,
    ],
  ] as const) {
    const i = names.indexOf(module),
      file = files[i];
    const before = Buffer.from(originals[i].replace(original, mutated));
    put(file, before);
    put("saved", "previous output");
    const r = run("build", ...project, ...flags, "-o", "saved");
    assert.equal(r.exitCode, code);
    assert.equal(read("saved").toString(), "previous output");
    assert.deepEqual(read(file), before);
    const report = JSON.parse(r.stdout.toString());
    assert.equal(report.report.error.code, "E" + code);
    assert.match(report.snapshot, /^[0-9a-f]{64}$/);
    if (code === 14 || code === 18) {
      assert.equal(report.suggestions.length, 1);
      const s = report.suggestions[0];
      assert.equal(s.file, file);
      assert.equal(s.requiresReview, true);
      assert.equal(s.verified.phase, "emit");
      assert.equal(s.verified.cSha256, hash(read("baseline")));
      assert.equal(before.subarray(s.start, s.end).toString(), s.expected);
      const fixed = Buffer.concat([
        before.subarray(0, s.start),
        Buffer.from(s.replacement),
        before.subarray(s.end),
      ]);
      assert.equal(fixed.toString(), originals[i]);
      const again = run(
        "check",
        ...project,
        ...flags,
        "--expect-snapshot",
        report.snapshot,
      );
      assert.deepEqual(JSON.parse(again.stdout.toString()), report);
      put(file, fixed);
      const stale = run(
        "check",
        ...project,
        ...flags,
        "--expect-snapshot",
        report.snapshot,
      );
      assert.equal(stale.exitCode, 22);
      assert.deepEqual(JSON.parse(stale.stdout.toString()).suggestions, []);
      assert.equal(run("emit", ...project, "-o", "fixed").exitCode, 0);
      assert.deepEqual(read("fixed"), read("baseline"));
    } else assert.deepEqual(report.suggestions, []);
    put(file, originals[i]);
    console.log(module, code, report.suggestions.length);
  }
  const src = 'module app pub fn start()->U64{val s="榫" val n=0 n=1 return n}';
  put("test", src);
  const check = () =>
    JSON.parse(
      run("check", "test", "--entry", "app.start", ...flags).stdout.toString(),
    );
  assert.equal(check().suggestions[0].start, Buffer.from(src).indexOf("val n"));
  put("test", src.replace("return n", "return true"));
  const invalid = check();
  assert.equal(invalid.report.error.code, "E14");
  assert.deepEqual(invalid.suggestions, []);
  put("test", src.replace("val n", "var n"));
  assert.deepEqual(check().suggestions, []);
  console.log(
    "byte offsets, stale revisions, guarded outputs and second error passed",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
