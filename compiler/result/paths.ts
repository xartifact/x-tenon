import { additions, build, caches } from "./wide/tools";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const dir = mkdtempSync(join(tmpdir(), "tenon-m35-"));
const wide = Bun.argv[3] === "--wide";
const env = {
  ...process.env,
  ...(wide ? caches(dir) : {}),
  GOCACHE: join(dir, "cache"),
  GOTOOLCHAIN: "local",
  GOENV: "off",
  GOFLAGS: "",
  CARGO_HOME: join(dir, "cargo"),
  CARGO_TARGET_DIR: join(dir, "target"),
  RUSTFLAGS: "",
  RUSTC_WRAPPER: "",
};
const builds = [
  ["tenon", "app", [cli, "build", "demo.tenon", "--entry", "packet.start", "-o", "app"]],
  ["go", "prog", ["go", "build", "-o", "prog", "demo.go"]],
  ["rustc", "rs", ["rustc", "--edition=2024", "demo.rs", "-o", "rs"]],
  ["cargo", "target/debug/demo", ["cargo", "build", "--offline", "--quiet"]],
  ...(wide ? additions.map((t) => [t.id, "prog-" + t.id, build(t, "prog-" + t.id)] as const) : []),
] as const;
try {
  writeFileSync(
    join(dir, "Cargo.toml"),
    '[package]\nname="demo"\nversion="0.1.0"\nedition="2024"\n[[bin]]\nname="demo"\npath="demo.rs"\n',
  );
  for (const [input, exit] of [
    ["ABC", 66],
    ["ZBC", 75],
    ["@BC", 74],
  ] as const) {
    for (const ext of ["tenon", "rs", "go", ...(wide ? ["zig", "c", "cpp"] : [])]) {
      const name = "demo." + ext;
      writeFileSync(
        join(dir, name),
        readFileSync(join(import.meta.dir, name), "utf8").replace("ABC", input),
      );
    }
    for (const [, file, cmd] of builds) {
      rmSync(join(dir, file), { force: true });
      const p = Bun.spawnSync([...cmd], { cwd: dir, env });
      assert.equal(p.exitCode, 0, p.stderr.toString());
    }
    for (let i = -1; i < 100; i++)
      for (let j = 0; j < builds.length; j++) {
        const [id, file] = builds[(i + j + builds.length) % builds.length];
        const exe = join(dir, file);
        const start = performance.now();
        const p = Bun.spawnSync([exe], { cwd: dir, env: { PATH: "" } });
        const ms = +(performance.now() - start).toFixed(3);
        assert.equal(p.exitCode, exit);
        assert.equal(p.stderr.toString(), exit === 74 ? "tenon: err packet.Issue.Bad\n" : "");
        assert.equal(p.stdout.length, 0);
        if (i >= 0)
          console.log(
            JSON.stringify({
              input,
              exit,
              id,
              i,
              ms,
              rss: p.resourceUsage!.maxRSS,
              bytes: statSync(exe).size,
            }),
          );
      }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
