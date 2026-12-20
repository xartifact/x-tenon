import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const cwd = mkdtempSync(join(tmpdir(), "tenon-host-"));
function run(cmd: string[], exit = 0) {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  assert.equal(p.exitCode, exit, cmd.join(" ") + " " + p.stderr.toString());
  return p.stdout.toString().trim();
}
try {
  const sdk = run(["xcrun", "--sdk", "macosx", "--show-sdk-path"]);
  const triple = run(["clang", "-dumpmachine"]);
  const file = join(import.meta.dir, "demo.tenon");
  const size = statSync(file).size;
  writeFileSync(
    join(cwd, "host.rs"),
    'fn main(){let s=std::fs::read_to_string(std::env::args().nth(1).unwrap()).unwrap();println!("{}",s.len());}',
  );
  writeFileSync(
    join(cwd, "host.ts"),
    'const b=await Bun.file(Bun.argv[2]).bytes();new TextDecoder("utf8",{fatal:true}).decode(b);console.log(b.length)',
  );
  const hosts = [];
  for (const [name, build, cmd] of [
    ["rust", ["rustc", "-O", "-C", "strip=symbols", "host.rs", "-o", "rs"], ["./rs"]],
    ["bun", [], ["bun", "host.ts"]],
    ["bun-standalone", ["bun", "build", "--compile", "host.ts", "--outfile", "ts"], ["./ts"]],
  ] as const) {
    const t = performance.now();
    if (build.length) run([...build]);
    const buildMs = build.length ? Math.round(performance.now() - t) : null;
    const ms = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      assert.equal(run([...cmd, file]), String(size));
      ms.push(+(performance.now() - start).toFixed(3));
    }
    const first = ms.shift();
    ms.sort((a, b) => a - b);
    hosts.push({
      name,
      buildMs,
      bytes: build.length ? statSync(join(cwd, cmd[0])).size : null,
      first,
      median: (ms[9] + ms[10]) / 2,
      p95: ms[18],
      samples: ms,
    });
  }
  writeFileSync(
    join(cwd, "probe.ll"),
    'target triple = "' + triple + '"\ndefine i32 @main() { ret i32 42 }\n',
  );
  run(["clang", "-isysroot", sdk, "-c", "probe.ll", "-o", "probe.o"]);
  run(["clang", "-isysroot", sdk, "probe.o", "-o", "probe"]);
  run(["./probe"], 42);
  console.log(
    JSON.stringify(
      {
        rust: run(["rustc", "-vV"]),
        cargo: run(["cargo", "-V"]),
        bun: Bun.version,
        clang: run(["clang", "--version"]).split("\n")[0],
        sdk: run(["xcrun", "--sdk", "macosx", "--show-sdk-version"]),
        triple,
        llvmSmokeExit: 42,
        hosts,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
