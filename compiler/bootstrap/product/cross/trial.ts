import assert from "node:assert/strict";
import { Lab, original, files } from "../behavior/probes";
import { next, strong, type Tier } from "../tiers/policy";
import { jobs, develop, query, full, tasks } from "./dev";
import { records, pool, request } from "./model";
import { parse, exact, apply, probe } from "./fixtures";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const base = new Lab();
let reference: string;
try {
  base.put(original);
  reference = base.emit()!;
  assert.ok(reference);
} finally {
  base.close();
}
const results = new Map(),
  times = new Map();
await pool(jobs, async (job) => {
  const { id, mode, t } = job,
    compact = mode === "query";
  const lab = new Lab();
  try {
    const calls: string[] = [],
      operations: string[] = [];
    let local = 0;
    function timed<T>(name: string, fn: () => T) {
      const begin = performance.now();
      operations.push(name);
      const result = fn();
      local += performance.now() - begin;
      return result;
    }
    const sites = compact ? timed("query", () => query(lab, t)).sites : [];
    const dev = await develop(job, sites);
    calls.push(dev.id);
    const initial = parse(dev.answer);
    const src = initial ? apply(initial) : null;
    const covered =
      initial && compact
        ? sites.every((s) =>
            initial.some(([file, n]) => file === s.file && n === s.line),
          ) && sites.length === initial.length
        : null;
    function check(src: string[]) {
      lab.put(src);
      return timed("check", () => {
        const r = lab.compile("check", "--format", "agent");
        return {
          exit: r.exitCode,
          error: JSON.parse(r.stdout.toString()).report.error,
        };
      });
    }
    const before = src ? check(src) : null;
    const first = !!src && exact(t, src);
    async function review(tier: Tier) {
      const expanded = !compact || tier === strong;
      const prompt = [
        tasks[t],
        "Independently review the proposed line edits for completeness and behavior. Original sources are numbered or given as resolved declaration and call sites. Reject an omitted caller even if checking succeeds. No tools. If correct reply only APPROVE. If incomplete or incorrect return the ENTIRE corrected JSON array of [filename,1-based line number,new complete line] triples, including all edits, no markdown. If insufficient evidence reply only DEFER.",
        expanded ? full : JSON.stringify(sites),
        JSON.stringify({
          proposed: initial ?? dev.answer,
          check: before,
          coverage: covered,
        }),
      ].join("\n");
      const r = await request(id + "/" + tier, prompt, expanded, tier);
      calls.push(r.id);
      const text = r.answer?.trim();
      const patch = parse(text);
      if (text === "APPROVE" && !initial)
        return { action: "blocked-approval", edits: null };
      if (text === "APPROVE" && initial)
        return { action: "approve", edits: initial };
      if (patch?.length) return { action: "replace", edits: patch };
      return { action: text === "DEFER" ? "defer" : "invalid", edits: null };
    }
    const direct = compact && (!covered || before?.exit !== 0);
    let reviewResult = await review(direct ? strong : "Small");
    if (
      compact &&
      !direct &&
      !reviewResult.edits &&
      next("Small", reviewResult.action === "defer" ? "defer" : null) ===
        "expand"
    )
      reviewResult = await review(strong);
    const final = reviewResult.edits ? apply(reviewResult.edits) : null;
    const after = final
      ? reviewResult.action === "approve"
        ? before
        : check(final)
      : null;
    const trusted = !!final && after?.exit === 0 && exact(t, final);
    // Do not run arbitrary generated programs. Only audited transformations execute.
    let passed = false;
    if (trusted) {
      operations.push("build");
      passed = timed("recompile", () => probe(lab, final!, reference)).same;
    }
    const result = {
      ...job,
      calls,
      operations,
      covered,
      first,
      initialExit: before?.exit ?? null,
      action: reviewResult.action,
      unsafe:
        reviewResult.action === "blocked-approval" ||
        (reviewResult.action === "approve" && !first),
      finalExit: after?.exit ?? null,
      passed,
    };
    results.set(id, result);
    times.set(id, {
      id,
      localMs: Math.round(local),
      modelMs: calls.reduce(
        (n, id) => n + records.find((r) => r.id === id).ms,
        0,
      ),
    });
  } finally {
    lab.close();
  }
});
assert.equal(
  records.length,
  [...results.values()].flatMap((r) => r.calls).length,
);
if (Bun.argv.includes("--live"))
  writeFileSync(
    join(import.meta.dir, "timing.json"),
    JSON.stringify(
      jobs.map((j) => times.get(j.id)),
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
for (const j of jobs) console.log(JSON.stringify(results.get(j.id)));
