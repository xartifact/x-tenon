import { ids, sample } from "./input";
import { join } from "node:path";
import { statSync } from "node:fs";
import assert from "node:assert/strict";
for (let round = -2; round < 24; round++) {
  const { data, exit } = sample(round);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[(i + round + ids.length) % ids.length];
    const exe = join(Bun.argv[2], id);
    const before = performance.now();
    const p = Bun.spawnSync([exe, data], { env: { PATH: "" }, timeout: 5000 });
    const ms = performance.now() - before;
    assert.equal(p.exitCode, exit, id + " " + p.stderr.toString());
    assert.equal(p.stdout.length + p.stderr.length, 0);
    const u = p.resourceUsage!;
    if (round >= 0)
      console.log(
        JSON.stringify({
          id,
          round,
          ms,
          cpuMs: Number(u.cpuTime.total) / 1000,
          rss: u.maxRSS,
          bytes: statSync(exe).size,
          exit: p.exitCode,
        }),
      );
  }
}
