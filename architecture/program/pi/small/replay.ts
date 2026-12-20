import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Keep the original grader and logs intact. Only recover a single enclosing JSON fence.
const raw = (await Bun.file("pi/small/results.jsonl").text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const fences = new Set<string>();
for (const row of raw) {
  const m = /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(row.answer);
  if (m) {
    fences.add(row.id);
    row.answer = m[1];
  }
  const a = JSON.parse(row.answer);
  assert(
    Array.isArray(a) &&
      a.length === (row.kind === "project" ? 9 : 12) &&
      a.every((v) => typeof v === "string"),
  );
}
const dir = mkdtempSync(join(tmpdir(), "tenon-score-"));
try {
  const file = join(dir, "answers.jsonl");
  writeFileSync(file, raw.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const result = Bun.spawnSync(["bun", "pi/score.ts", file]);
  if (result.exitCode !== 0) throw Error(result.stderr.toString());
  for (const line of result.stdout.toString().trim().split("\n")) {
    const item = JSON.parse(line);
    console.log(JSON.stringify({ ...item, strictJSON: !fences.has(item.id) }));
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
