import { openTrial, pool } from "../cross/model";
import { files, original } from "../behavior/probes";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "tenon-session-"));
const sites = ["node", "append", "offset", "slot"].map((name, i) => {
  const f = [4, 4, 10, 9][i],
    start = original[f].indexOf("fn " + name + "(");
  assert.ok(start >= 0);
  return f + 1 + ":" + (Buffer.byteLength(original[f].slice(0, start)) + 3);
});
const rows: any[] = [];
try {
  original.forEach((s, i) => writeFileSync(join(dir, files[i]), s));
  const line = sites.join(" ");
  const res = Bun.spawnSync(
    [resolve(Bun.argv[2]), "serve", ...files, "--entry", "emit.start"],
    {
      cwd: dir,
      env: { PATH: "" },
      stdin: Buffer.from(line + "\nbrief " + line + "\n"),
    },
  );
  assert.equal(res.exitCode, 0);
  rows.push(
    ...res.stdout
      .toString()
      .trim()
      .split("\n")
      .slice(1)
      .map((x) => JSON.parse(x).symbols),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const { request } = openTrial(join(import.meta.dir, "small.jsonl"));
const jobs = [0, 1, 2].flatMap((round) =>
  [0, 1].map((i) => ({ round, mode: (i + round) % 2 })),
);
await pool(jobs, async ({ round, mode }) => {
  const symbols = rows[mode].slice(round).concat(rows[mode].slice(0, round));
  const goal =
    "For a cross-module signature migration, pick the declaration with the most call sites outside its declaration file (count each byte position separately). Break ties by first appearance. Reply ONLY with its decimal byte offset, no explanation.\n";
  const counts = symbols.map(
    (s: any) =>
      s.calls.filter((c: any) => c.file !== s.declaration.file).length,
  );
  const want = symbols[counts.indexOf(Math.max(...counts))].declaration.byte;
  const id = round + "/" + (mode ? "brief" : "full");
  const r = await request(id, goal + JSON.stringify(symbols), false);
  Object.assign(
    jobs.find((j) => j.round === round && j.mode === mode)!,
    {
      id,
      counts,
      want,
      pass: r.answer?.trim() === String(want),
      usage: r.usage,
    },
  );
});
for (const job of jobs) console.log(JSON.stringify(job));
