import { checkFiles } from "../../architecture/program/frontend/check";
import { run } from "../../architecture/program/run";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const demo = readFileSync(join(import.meta.dir, "demo.tenon"), "utf8");
const source = (body: string, type = "U64") =>
  "module demo\npub fn start() -> " + type + " {\n  " + body + "\n}\n";
const cases = [
  ["demo", demo, "ok", "42"],
  ["changed", demo.replace("40", "39"), "ok", "41"],
  ["left", source("return 10 - 2 - 3"), "ok", "5"],
  ["bool", source("val flag = true return flag", "Bool"), "ok", true],
  ["max", source("return 18446744073709551615"), "ok", "18446744073709551615"],
  ["underflow", source("return 0 - 1"), "ok", "overflow"],
  ["overflow", source("return 18446744073709551615 + 1"), "ok", "overflow"],
  ["literal", source("return 18446744073709551616"), "invalid", "range"],
  ["unknown", source("return absent"), "invalid", "unknown"],
  ["duplicate", source("val x = 1 val x = 2 return x"), "invalid", "duplicate"],
  ["type", source("return true"), "invalid", "type"],
  ["arithmetic", source("return true + 1"), "invalid", "type"],
  ["grammar", source("return (2)"), "invalid", "grammar"],
  ["mutable", source("var x = 1 return x"), "unsupported", "1"],
] as const;
const cli = Bun.argv[2] && resolve(Bun.argv[2]);
const tmp = mkdtempSync(join(tmpdir(), "tenon-compare-"));
try {
  for (const [id, text, status, expected] of cases) {
    const files = { demo: text };
    const ref = checkFiles(files);
    assert.equal(ref.status, status === "unsupported" ? "ok" : status, id);
    const r = ref.status === "ok" ? run(files, "demo.start") : undefined;
    const observed = r ? (r.ok ? r.value : r.error?.code) : ref.error?.code;
    assert.equal(observed, expected, id);
    if (expected === "overflow") assert.equal(r?.phase, "run");
    if (cli) {
      const file = join(tmp, id + ".tenon");
      writeFileSync(file, text);
      const p = Bun.spawnSync([cli, "check", file, "--format", "json"], {
        cwd: tmp,
        env: { PATH: "" },
        timeout: 5000,
      });
      assert.equal(
        p.exitCode,
        { ok: 0, invalid: 1, unsupported: 2 }[status],
        id + " " + p.stderr.toString(),
      );
      const result = JSON.parse(p.stdout.toString());
      assert.equal(result.status, status, id);
      if (status === "invalid") {
        assert.equal(result.error.code, expected, id);
        if (["unknown", "literal"].includes(id))
          assert.deepEqual([result.error.line, result.error.column], [3, 10], id);
      }
    }
    console.log(JSON.stringify({ id, text, status, reference: ref.status, observed }));
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
