import { join, resolve } from "node:path";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const exe = resolve(Bun.argv[2]);
const dir = mkdtempSync(join(tmpdir(), "tenon-scale-"));
try {
  const inputs = [0, 32, 128, 512, 1024].map((n) => {
    const names = Array.from(
      { length: n },
      (_, i) => "dep" + String(i).padStart(4, "0"),
    );
    const path = join(dir, String(n));
    const source =
      "module example\n" + names.map((x) => "import " + x + "\n").join("");
    writeFileSync(path, source);
    return {
      path,
      inventory: names.reverse().join(" "),
      n,
      bytes: source.length,
    };
  });
  for (let round = -2; round < 15; round++) {
    for (let k = 0; k < inputs.length; k++) {
      const { path, inventory, n, bytes } =
        inputs[(k + round + inputs.length) % inputs.length];
      const start = performance.now();
      const p = Bun.spawnSync([exe, path, inventory], {
        env: { PATH: "" },
        timeout: 10000,
      });
      const ms = performance.now() - start;
      assert.equal(p.exitCode, 0);
      assert.equal(p.stderr.length, 0);
      assert.equal(p.stdout.length, 15 + 11 * n);
      if (round >= 0) console.log(JSON.stringify({ round, n, bytes, ms }));
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
