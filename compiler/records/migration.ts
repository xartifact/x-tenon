import { checkFiles } from "../../architecture/program/frontend/check";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const dir = mkdtempSync(join(tmpdir(), "tenon-view-"));
function check(src: string, status = "ok") {
  const ref = checkFiles({ src });
  writeFileSync(join(dir, "src"), src);
  const p = Bun.spawnSync([cli, "check", "src", "--format", "json"], {
    cwd: dir,
  });
  const native = JSON.parse(p.stdout.toString());
  assert.equal(ref.status, status, JSON.stringify(ref.error));
  assert.equal(native.status, status, JSON.stringify(native.error));
  assert.equal(
    native.error?.code ?? "",
    status === "unsupported" ? "profile" : (ref.error?.code ?? ""),
  );
  const warnings = (native.warnings ?? []).map(({ span, ...w }: any) => w);
  assert.deepEqual(warnings, ref.warnings);
  return native;
}
try {
  const text = readFileSync(join(import.meta.dir, "stream.ten"), "utf8");
  const lines = text.trim().split("\n");
  const decl = lines.splice(1, 1)[0];
  for (const src of [text, lines.join("\n") + "\n" + decl + "\n"]) {
    const canonical = "// 榫\n" + src;
    const old = canonical.replace("-> Frame", "-> view Frame");
    const first = check(canonical);
    assert(!first.warnings);
    const migrated = check(old);
    const [warning] = migrated.warnings;
    assert.equal(warning.code, "redundant_view");
    assert.equal(warning.fn, "stream.decode");
    const bytes = Buffer.from(old);
    const fixed =
      bytes.subarray(0, warning.span.start).toString() +
      warning.replacement +
      bytes.subarray(warning.span.end).toString();
    assert.equal(fixed, canonical);
    assert.deepEqual(check(fixed), first);
    assert.deepEqual(
      migrated.hir.functions[0].sources,
      first.hir.functions[0].sources,
    );
  }
  assert(
    !check("module m pub fn f(x:read Bytes)->view Bytes from x{return x}")
      .warnings,
  );
  check("module m pub fn f(x:read Bytes)->Bytes{return x}", "unsupported");
  check("module m pub fn f()->view U64{return 1}", "invalid");
  check(
    "module m pub struct P{x:U64} pub fn f()->view P{return P(1)}",
    "invalid",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
