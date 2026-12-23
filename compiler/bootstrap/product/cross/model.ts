import { ask } from "../../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { hash } from "../behavior/probes";
import type { Tier } from "../tiers/policy";
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const path = join(
  import.meta.dir,
  Bun.argv.includes("--recovery") ? "retry.jsonl" : "raw.jsonl",
);
export const { records, request } = openTrial(path);
export function openTrial(path: string) {
  const records: any[] = existsSync(path)
    ? readFileSync(path, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];
  async function request(
    id: string,
    body: string,
    full: boolean,
    tier: Tier = "Small",
  ) {
    const prompt = full ? [spec, grammar, body].join("\n") : body,
      limit = 90000;
    let r = records.find((r) => r.id === id);
    if (!r) {
      assert.ok(Bun.argv.includes("--live"), "missing " + id);
      const start = performance.now();
      let reply;
      try {
        reply = await ask(prompt, skillPath, limit, tier);
      } catch (e) {
        if (!(e instanceof Error && e.message.startsWith("pi timed out after")))
          throw e;
        reply = { timeout: true, usage: null, answer: null };
      }
      r = {
        id,
        tier,
        full,
        revision,
        limit,
        hash: hash(prompt),
        ms: Math.round(performance.now() - start),
        ...reply,
      };
      appendFileSync(path, JSON.stringify(r) + "\n");
      records.push(r);
      console.error(records.length, id, r.ms);
    }
    assert.deepEqual(
      [r.tier, r.full, r.revision, r.limit, r.hash],
      [tier, full, revision, limit, hash(prompt)],
    );
    if (!r.timeout)
      assert.deepEqual(
        [r.provider, r.model, r.thinking, r.loaded],
        ["x-herald", tier, "high", true],
      );
    return r;
  }
  return { records, request };
}
export async function pool<T>(jobs: T[], run: (j: T) => Promise<void>) {
  const pending = jobs.slice();
  async function worker() {
    while (pending.length) await run(pending.shift()!);
  }
  const result = await Promise.allSettled([worker(), worker(), worker()]);
  for (const r of result) if (r.status === "rejected") throw r.reason;
}
