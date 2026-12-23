import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Lab, original } from "../behavior/probes";
import { tasks, full, query } from "./dev";
import { parse, apply, exact, probe } from "./fixtures";
import { request } from "./model";
assert.ok(Bun.argv.includes("--recovery"));
const path = (name: string) => join(import.meta.dir, name);
const raw = readFileSync(path("raw.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const failed = raw.find((r) => r.id === "query/0/3/dev");
assert.equal(parse(failed.answer), null);
assert.equal(
  raw.find((r) => r.id === "query/0/3/Plan").answer.trim(),
  "APPROVE",
);
const lab = new Lab();
try {
  lab.put(original);
  const reference = lab.emit()!;
  const { sites } = query(lab, 0);
  const prompt = [
    tasks[0],
    "The prior answer failed JSON parsing. APPROVE cannot be applied. Reissue all edits as a valid raw JSON array of [filename,1-based line number,new complete line] triples. No tools, no prose. Validate syntax, coverage and argument ordering.",
    full,
    JSON.stringify({ sites, prior: failed.answer }),
  ].join("\n");
  const r = await request("query/0/3/reissue", prompt, true, "Plan");
  const start = performance.now();
  const edits = parse(r.answer),
    src = edits ? apply(edits) : null;
  if (src) lab.put(src);
  const check = src ? lab.compile("check").exitCode : null;
  const trusted = !!src && check === 0 && exact(0, src);
  const passed = trusted && probe(lab, src!, reference).same;
  if (Bun.argv.includes("--live"))
    writeFileSync(
      path("retry-time.json"),
      JSON.stringify({ localMs: Math.round(performance.now() - start) }) + "\n",
      { flag: "wx" },
    );
  console.log(
    JSON.stringify({ check, trusted, passed, usage: r.usage, ms: r.ms }),
  );
} finally {
  lab.close();
}
