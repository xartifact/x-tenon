import { authorized, type Scope } from "../verified/policy";
import assert from "node:assert/strict";
import {
  readFileSync,
  existsSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const cli = resolve(Bun.argv[2]);
const cwd = mkdtempSync(join(tmpdir(), "tenon-decision-"));
const run = (args: string[], dir = cwd) =>
  Bun.spawnSync(args, { cwd: dir, env: { PATH: "" }, timeout: 10000 });
const base = [cli, "refactor", "app", "lib", "dest", "--entry", "app.start"];
try {
  writeFileSync(
    join(cwd, "app"),
    "module app import lib import dest pub fn start()->U64{return lib.calc(8) + lib.calc(3)}",
  );
  writeFileSync(
    join(cwd, "lib"),
    "module lib pub fn calc(x: U64)->U64{return x + 3} fn keep()->U64{return 1}",
  );
  writeFileSync(join(cwd, "dest"), "module dest pub fn keep()->U64{return 0}");
  for (const [operation, flags, calls] of [
    ["EXTRACT helper", ["--extract", "helper"], 0],
    ["MOVE dest", ["--move", "dest"], 2],
    ["ADD-PARAM mode 7", ["--add-param", "mode", "7"], 2],
  ] as const) {
    const r = run([...base, "--at", "lib", "18", ...flags]);
    assert.equal(r.exitCode, 0);
    const preview = JSON.parse(r.stdout.toString());
    const {
      snapshot,
      plan: { candidate, preservation },
    } = preview;
    assert.deepEqual(preservation.facts, {
      functions: 1,
      input: "U64",
      effects: "read-only",
      migratedCalls: calls,
    });
    const destination = operation.split(" ")[0];
    const grant = {
      operation,
      snapshot,
      candidate,
      file: "lib",
      byte: 18,
      destination,
    };
    const scope: Scope = {
      input: "U64",
      maxFunctions: 1,
      maxMigratedCalls: calls,
    };
    const deny = (req = grant, p = preview, s = scope) =>
      assert.equal(authorized(grant, req, p, s), null);
    assert.equal(authorized(null, grant, preview, scope), null);
    assert.equal(authorized(grant, grant), null);
    deny({ ...grant, operation: "MOVE elsewhere" });
    deny({ ...grant, destination: "elsewhere" });
    deny(grant, { ...preview, snapshot: "wrong" });
    deny(grant, {
      ...preview,
      plan: {
        ...preview.plan,
        preservation: { ...preservation, verified: false },
      },
    });
    deny(grant, preview, { ...scope, input: "read Bytes" });
    deny(grant, preview, { ...scope, maxFunctions: 0 });
    if (calls) deny(grant, preview, { ...scope, maxMigratedCalls: 1 });
    const approved = authorized(grant, grant, preview, scope);
    assert.ok(approved?.includes("--require-proof"));
    const path = join(cwd, "lib");
    const before = readFileSync(path, "utf8");
    writeFileSync(path, before.replace("x + 3", "x + 4"));
    const stale = run([...base, ...approved!]);
    assert.equal(stale.exitCode, 22);
    assert.equal(existsSync(join(cwd, destination)), false);
    writeFileSync(path, before);
    const pub = run([...base, ...approved!]);
    assert.equal(pub.exitCode, 0, pub.stdout.toString());
    const dir = join(cwd, destination);
    assert.equal(run([cli, "build", "--locked", "-o", "run"], dir).exitCode, 0);
    assert.equal(run(["./run"], dir).exitCode, 17);
    console.log(
      operation,
      "exact grant passed, mismatches declined, locked result 17",
    );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
