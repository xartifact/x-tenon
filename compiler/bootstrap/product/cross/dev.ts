import { Lab, original, files } from "../behavior/probes";
import { pool, request } from "./model";
import assert from "node:assert/strict";
export const names = ["node", "append"];
export const tasks = [
  "In expr.node swap parameter positions 3 and 4 (kind and arity, both U64).",
  "In expr.append swap positions 5 and 6 (begin: U64 and atomOnly: Bool).",
].map(
  (x) =>
    x +
    " Count from 1. Migrate the declaration and all callers including blocks.tenon. Keep behavior, argument expressions, access modes and all other code unchanged.",
);
export const jobs = Array.from({ length: 12 }, (_, i) => {
  const t = (i >> 1) % 2,
    round = 1 + Math.floor(i / 4),
    mode = (i + t + round) % 2 ? "query" : "full";
  return { t, round, mode, id: [mode, t, round].join("/") };
});
export function query(lab: Lab, t: number) {
  lab.put(original);
  const at =
    Buffer.byteLength(original[4].split("fn " + names[t] + "(")[0]) + 3;
  const start = performance.now();
  const r = lab.compile("query", "--at", files[4], String(at));
  const ms = performance.now() - start;
  assert.equal(r.exitCode, 0);
  const { snapshot, symbol } = JSON.parse(r.stdout.toString());
  assert.equal(symbol.calls.length, t ? 4 : 6);
  assert.equal(symbol.arity, 6);
  const sites = [symbol.declaration, ...symbol.calls];
  assert.deepEqual(
    [...new Set(sites.map((s) => s.file))],
    ["expr.tenon", "blocks.tenon"],
  );
  return { sites, snapshot, ms };
}
export const full = [4, 6]
  .map(
    (i) =>
      files[i] +
      "\n" +
      original[i]
        .split("\n")
        .map((s, k) => k + 1 + " " + s)
        .join("\n"),
  )
  .join("\n");
export async function develop(job: (typeof jobs)[number], sites: any[]) {
  const { id, t, mode } = job;
  const context = mode === "full" ? full : JSON.stringify(sites);
  return request(
    id + "/dev",
    [
      tasks[t],
      "Only expr.tenon and blocks.tenon are affected. No tools. Return ONLY a raw JSON array of [filename,1-based line number,new complete line] triples. One per changed line, no markdown or explanation. Filename includes .tenon. Omit line numbers from replacement text. Preserve spelling and spacing except for the swap. The input contains numbered sources or compiler-resolved sites with source excerpts.",
      context,
    ].join("\n"),
    mode === "full",
  );
}
if (import.meta.main) {
  const l = new Lab();
  try {
    const sites = names.map((_, t) => query(l, t).sites);
    await pool(jobs, async (j) => {
      await develop(j, sites[j.t]);
    });
  } finally {
    l.close();
  }
}
