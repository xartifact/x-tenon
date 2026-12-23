import { run } from "../../architecture/program/run";
import { checkFiles } from "../../architecture/program/frontend/check";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const dir = mkdtempSync(join(tmpdir(), "tenon-visible-"));
const lib = "module lib pub struct Point {x:U64}";
const other = lib.replace("module lib", "module other");
const bridge =
  "module bridge import lib pub fn make()->Point{return Point(2)} pub fn get(p:read Point)->U64{return p.x}";
const app =
  "module app import lib pub fn start()->U64{val p=Point(2) return p.x}";
const inferred =
  "module app import bridge pub fn start()->U64{val p=bridge.make() return p.x}";
const ranked = {
  ranks:
    "module ranks pub trait Ranked {rank:U64} pub fn score<T:Ranked>(p:read T)->U64{return p.rank()}",
  lib: "module lib import ranks pub struct Point {x:U64} impl Ranked for Point {rank=x}",
  other:
    "module other import ranks pub struct Point {y:U64} impl Ranked for Point {rank=y}",
  bridge,
  app: "module app import bridge import ranks import other pub fn start()->U64{val p=bridge.make() val q=Point(40) return ranks.score(p)+ranks.score(q)}",
};
const cases: [string, Record<string, string>, string?][] = [
  ["implicit result", { lib, bridge, app: inferred }],
  [
    "shadowed field",
    {
      lib,
      bridge,
      other: other.replace("x:", "y:"),
      app: inferred.replace("import bridge", "import bridge import other"),
    },
  ],
  [
    "forward implicit result",
    { lib, bridge, app: inferred.replace("p.x", "bridge.get(p)") },
  ],
  [
    "no constructor leak",
    {
      lib,
      bridge,
      app: inferred.replace("return p.x", "val q=Point(3) return q.x"),
    },
    "app",
  ],
  ["distinct witnesses", ranked],
  [
    "missing witness",
    { ...ranked, other: ranked.other.split(" impl")[0] },
    "app",
  ],
  ["direct", { lib, app }],
  ["unrelated", { other, lib, app }],
  [
    "same module",
    { lib: lib + " pub fn start()->U64{val p=Point(2) return p.x}" },
  ],
  ["not imported", { lib, app: app.replace("import lib", "") }, "app"],
  ["qualified", { lib, app: app.replace("Point(", "lib.Point(") }, "app"],
  [
    "ambiguous",
    { lib, other, app: app.replace("import lib", "import lib import other") },
    "app",
  ],
  [
    "private declaration",
    { lib: lib.replace("pub struct", "struct"), app },
    "lib",
  ],
  [
    "private factory",
    {
      lib: lib + " fn make()->Point{return Point(2)}",
      app: app.replace("Point(2)", "lib.make()"),
    },
    "app",
  ],
  [
    "transitive",
    { lib, bridge, app: app.replace("import lib", "import bridge") },
    "app",
  ],
  [
    "same foreign declaration",
    {
      lib,
      bridge,
      app: app
        .replace("import lib", "import lib import bridge")
        .replace("Point(2)", "bridge.make()"),
    },
  ],
  [
    "different result",
    {
      lib,
      bridge,
      other,
      app: "module app import other import bridge pub fn make()->Point{return bridge.make()}",
    },
    "app",
  ],
  [
    "different parameter",
    {
      lib,
      bridge,
      other,
      app: app
        .replace("import lib", "import other import bridge")
        .replace("p.x", "bridge.get(p)"),
    },
    "app",
  ],
];
try {
  for (const [id, input, bad] of cases) {
    for (const entries of [
      Object.entries(input),
      Object.entries(input).reverse(),
    ]) {
      const files = Object.fromEntries(entries);
      for (const [name, src] of entries) writeFileSync(join(dir, name), src);
      const ref = checkFiles(files);
      const p = Bun.spawnSync(
        [cli, "check", ...Object.keys(files), "--format", "json"],
        { cwd: dir },
      );
      const rust = JSON.parse(p.stdout.toString());
      for (const [engine, r] of [
        ["ref", ref],
        ["rust", rust],
      ] as const) {
        const ctx = JSON.stringify({ id, engine, error: r.error });
        assert.equal(r.status, bad ? "invalid" : "ok", ctx);
        if (bad) {
          assert.equal(
            engine === "ref" ? ref.error?.file : rust.file,
            bad,
            ctx,
          );
          assert(r.error?.line > 0 && r.error?.column > 0, ctx);
        }
      }
      assert.equal(p.exitCode, bad ? 1 : 0, id);
      if (id === "distinct witnesses") {
        const interpreted = run(files, "app.start", 100000, false, "concise");
        assert.equal(interpreted.value, "42", JSON.stringify(interpreted));
        const built = Bun.spawnSync(
          [
            cli,
            "build",
            ...Object.keys(files),
            "--entry",
            "app.start",
            "-o",
            "demo",
          ],
          { cwd: dir },
        );
        assert.equal(built.exitCode, 0, built.stdout.toString());
        assert.equal(
          Bun.spawnSync([join(dir, "demo")], { cwd: dir }).exitCode,
          42,
        );
      }
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
