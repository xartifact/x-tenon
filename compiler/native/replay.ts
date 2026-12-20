import { revision } from "../../architecture/program/frontend/tasks";
import { run } from "../../architecture/program/run";
import { prompt } from "./trial";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const rows = (path: string) =>
  readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
const cwd = mkdtempSync(join(tmpdir(), "tenon-native-"));
function check(source: string, entry: string, expected: string, diagnostic?: string) {
  const output = join(cwd, "program");
  rmSync(output, { force: true });
  writeFileSync(join(cwd, "test.tenon"), source);
  const r = Bun.spawnSync([cli, "build", "test.tenon", "--entry", entry, "-o", "program"], { cwd });
  const status = JSON.parse(r.stdout.toString());
  if (expected === "reject") {
    assert.equal(status.error.code, diagnostic);
    assert(!existsSync(output));
    assert.notEqual(r.exitCode, 0);
    return;
  }
  assert.equal(r.exitCode, 0, r.stdout.toString());
  const [module] = entry.split(".");
  const reference = run({ [module]: source }, entry);
  if (expected === "overflow") {
    assert.equal(reference.phase, "run");
    assert.equal(reference.error?.code, "overflow");
  } else assert.equal(reference.value, expected);
  const native = Bun.spawnSync([output], { cwd, env: { PATH: "" }, timeout: 3000 });
  const code = expected === "overflow" ? 70 : BigInt(expected) > 255n ? 71 : Number(expected);
  const message =
    code === 71 && BigInt(expected) > 255n
      ? "tenon: exit out of range: " + expected
      : (diagnostic ?? "");
  assert.equal(native.exitCode, code);
  assert.equal(native.stderr.toString().trim(), message);
  assert.equal(native.stdout.length, 0);
}
try {
  for (const c of rows("baseline/cases.jsonl")) {
    const reject = c.status !== "ok" || c.id === "bool";
    const code = c.id === "bool" ? "entry_type" : c.id === "mutable" ? "profile" : c.observed;
    check(
      c.text,
      "demo.start",
      reject ? "reject" : c.observed,
      reject ? code : c.observed === "overflow" ? "tenon: U64 " + c.id : undefined,
    );
    console.log(JSON.stringify({ id: c.id, result: reject ? code : c.observed }));
  }
  const trials = rows(Bun.argv[3] ?? "native/small.jsonl").sort((a, b) => a.trial - b.trial);
  assert.deepEqual(
    trials.map((r) => r.trial),
    [1, 2, 3],
  );
  for (const row of trials) {
    assert.deepEqual(row.revision, revision);
    assert(
      row.model === "Small" &&
        row.provider === "x-herald" &&
        row.thinking === "high" &&
        row.loaded &&
        row.prompt === prompt,
    );
    const { source } = JSON.parse(row.answer);
    writeFileSync(join(cwd, "test.tenon"), source);
    const hir = JSON.parse(
      Bun.spawnSync([cli, "check", "test.tenon"], { cwd }).stdout.toString(),
    ).hir;
    assert.deepEqual(
      hir.functions.map((f: any) => f.name),
      ["safe", "high", "low", "wide"],
    );
    const ops = hir.functions.map((f: any) => f.values.map((v: any) => v.op));
    assert.deepEqual(
      ops.map((os: any[]) => os.map((o) => o.kind).filter((k) => ["add", "subtract"].includes(k))),
      [["subtract", "subtract"], ["add", "subtract"], ["subtract"], ["subtract"]],
    );
    assert.deepEqual(
      ops[0].filter((o: any) => o.kind === "bind").map((o: any) => o.name),
      ["top", "prior"],
    );
    assert(ops[2].some((o: any) => o.kind === "bind" && o.name === "unused"));
    assert(!ops[2].some((o: any) => o.kind === "read"));
    check(source, "limits.safe", "42");
    check(source, "limits.high", "overflow", "tenon: U64 overflow");
    check(source, "limits.low", "overflow", "tenon: U64 underflow");
    check(source, "limits.wide", "18446744073709551614");
    console.log(JSON.stringify({ trial: row.trial, passed: true, entries: 4, usage: row.usage }));
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
