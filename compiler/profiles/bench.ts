import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { sample } from "../loops/bench/input";

const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const root = mkdtempSync(join(tmpdir(), "tenon-profiles-"));
const modes = ["debug", "release"];
const entry = ["scan.ten", "--entry", "scan.start"];
function command(cwd: string, args: string[]) {
  const t = performance.now();
  const p = Bun.spawnSync([cli, ...args], { cwd, timeout: 20000 });
  const ms = performance.now() - t;
  assert.equal(p.exitCode, 0, p.stdout.toString() + p.stderr.toString());
  return { ms, report: JSON.parse(p.stdout.toString()) };
}
function allocated(paths: string[]) {
  const files = new Map<string, number>();
  for (const path of paths) {
    const st = statSync(path, { bigint: true });
    files.set(String(st.dev) + "/" + st.ino, Number(st.blocks) * 512);
  }
  return {
    inodes: files.size,
    bytes: [...files.values()].reduce((a, b) => a + b, 0),
  };
}
try {
  for (let round = -2; round < 24; round++) {
    const { data, exit } = sample(round);
    for (const profile of round % 2 ? [...modes].reverse() : modes) {
      const dir = mkdtempSync(join(root, profile));
      copyFileSync(
        join(import.meta.dir, "../loops/bench/scan.ten"),
        join(dir, "scan.ten"),
      );
      const build = command(dir, [
        "build",
        ...entry,
        "-o",
        "demo",
        "--profile",
        profile,
      ]);
      assert.equal(build.report.profile, profile);
      const binary = join(dir, "demo");
      const run = () => {
        const t = performance.now();
        const p = Bun.spawnSync([binary, data], {
          env: { PATH: "" },
          timeout: 5000,
        });
        const ms = performance.now() - t;
        assert.equal(p.exitCode, exit);
        assert.equal(p.stderr.length + p.stdout.length, 0);
        return { runMs: ms, exit: p.exitCode };
      };
      run();
      const measured = run();
      const flags = ["--store", "store", "--lock", "artifact.lock"];
      const locked = command(dir, [
        "store",
        "lock",
        ...flags,
        ...entry,
        "--out",
        "initial",
        "--profile",
        profile,
      ]);
      const reuse = command(dir, [
        "store",
        "rebuild",
        ...flags,
        "--out",
        "reused",
      ]);
      assert.equal(reuse.report.profile, profile);
      assert.equal(reuse.report.object, locked.report.object);
      const paths = ["a", "b", "c", "d"].map((name) => {
        mkdirSync(join(dir, name));
        return join(dir, name, "demo");
      });
      const links = command(dir, [
        "store",
        "fanout",
        ...flags,
        ...paths.flatMap((p) => ["--out", p]),
      ]);
      assert.equal(links.report.profile, profile);
      const shared = allocated([
        ...paths,
        join(dir, "initial"),
        join(dir, "reused"),
      ]);
      // Count four separate, fresh builds from this run for the independent baseline.
      const stats = statSync(binary);
      if (round >= 0)
        console.log(
          JSON.stringify({
            round,
            profile,
            buildMs: build.ms,
            ...measured,
            reuseMs: reuse.ms,
            fanoutMs: links.ms,
            size: stats.size,
            shared,
            lockBytes: statSync(join(dir, "artifact.lock")).blocks * 512,
            independent:
              round === 23 ? allocated(independent(profile, binary)) : null,
          }),
        );
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
function independent(profile: string, first: string) {
  const paths = [first];
  for (let i = 1; i < 4; i++) {
    const dir = mkdtempSync(join(root, "separate"));
    copyFileSync(
      join(import.meta.dir, "../loops/bench/scan.ten"),
      join(dir, "scan.ten"),
    );
    command(dir, ["build", ...entry, "-o", "demo", "--profile", profile]);
    paths.push(join(dir, "demo"));
  }
  return paths;
}
