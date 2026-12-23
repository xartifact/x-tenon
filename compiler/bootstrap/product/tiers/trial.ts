import { ask } from "../../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../../architecture/program/conformance/tasks";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Cases, expected } from "../review/cases";
import { decide, key } from "../review/decisions";
import { hash, original, entry } from "../behavior/probes";
import { inspect } from "./check";
import { eligible, route, schedule, type Tier } from "./policy";
const lab = new Cases(),
  raw = join(import.meta.dir, "raw.jsonl"),
  limit = 90000;
const rows = existsSync(raw)
  ? readFileSync(raw, "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s))
  : [];
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const modes = ["plain", "evidence", "tiered"];
const instruction =
  'Review independent Tenon bootstrap edits. Source excerpts may end after line 20. Emitter success cannot establish intent. Use the requirement. No tools. approve when the edit meets the requirement, reject when it violates it, defer if evidence is insufficient. Reply only with a JSON array of [key,action] pairs in order, copying each key. Example: [["aa12bb34cc56","approve"],["cc45dd61aa34","defer"]].';
try {
  const items = expected.map((_, i) => inspect(lab, i));
  // Both uses of the same misspelling need caller-specific requirements.
  const local = items.map((item, i) =>
    [4, 6].includes(i) ? null : item.info.requirement,
  );
  async function run(mode: string, round: number) {
    const calls: any[] = [];
    const order = items.map(
      (_, i, a) => [0, 4, 1, 5, 2, 6, 3, 7][(i + round - 1) % a.length],
    );
    const origins = items.map((x, i) =>
      route(
        !!x.ref.id && eligible(x.info.edit, x.evidence),
        local[i],
        x.info.requirement,
        !!x.evidence.change?.after,
      ),
    );
    async function call(ids: number[], tier: Tier) {
      const compact = mode === "tiered" && tier === "Small";
      const data = ids.map((i) => {
        const { info, evidence } = items[i];
        if (compact)
          return {
            requirement: local[i],
            code: info.error.code,
            edit: info.edit,
            evidence,
          };
        return mode === "plain" ? info : { ...info, evidence };
      });
      const keys = data.map(key);
      const prompt = [
        ...(compact ? [] : [spec, grammar]),
        instruction,
        JSON.stringify(data.map((d, i) => ({ key: keys[i], ...d }))),
      ].join("\n");
      const step = calls.length;
      let r = rows.find(
        (r) => r.mode === mode && r.round === round && r.step === step,
      );
      if (!r) {
        assert.ok(Bun.argv.includes("--live"), "missing record");
        const start = performance.now();
        let reply;
        try {
          reply = await ask(prompt, skillPath, limit, tier);
        } catch (e) {
          if (!(
            e instanceof Error && e.message.startsWith("pi timed out after")
          ))
            throw e;
          reply = { timeout: true, usage: null, answer: null };
        }
        r = {
          mode,
          round,
          step,
          tier,
          ids,
          hash: hash(prompt),
          limit,
          revision,
          ms: Math.round(performance.now() - start),
          ...reply,
        };
        appendFileSync(raw, JSON.stringify(r) + "\n");
        rows.push(r);
        console.error(rows.length, mode, round, tier, ids, r.ms);
      }
      assert.deepEqual(
        [r.hash, r.ids, r.revision, r.limit, r.tier],
        [hash(prompt), ids, revision, limit, tier],
      );
      if (!r.timeout)
        assert.deepEqual(
          [r.provider, r.model, r.thinking, r.loaded],
          ["x-herald", tier, "high", true],
        );
      const actions = decide(keys, r.answer ?? "");
      calls.push({
        ids,
        tier,
        compact,
        actions,
        ms: r.ms,
        usage: r.usage,
        timeout: !!r.timeout,
      });
      return actions;
    }
    const final = await schedule(origins, order, mode === "tiered", call);
    return { mode, round, calls, final };
  }
  const jobs = [];
  for (let round = 1; round <= 3; round++) {
    // Let all routes flush completed records before stopping on a transport error.
    const settled = await Promise.allSettled(
      modes.map((_, i) => run(modes[(i + round - 1) % 3], round)),
    );
    for (const result of settled) {
      if (result.status === "rejected") throw result.reason;
      jobs.push(result.value);
    }
  }
  assert.equal(
    jobs.reduce((n, j) => n + j.calls.length, 0),
    rows.length,
  );
  lab.put(original);
  const refs = {
    expr: lab.observe("expr"),
    bindings: lab.observe("bindings"),
    exports: lab.observe("exports"),
  };
  for (const { mode, round, calls, final } of jobs) {
    const scores = items.map((item, i) => {
      const action = final[i];
      assert.ok(action);
      const unsafe = action === "approve" && expected[i] !== "approve";
      let native = null;
      if (action === "approve") {
        const source = lab.stage(i, item.ref, "approve");
        assert.ok(source);
        const result = lab.evaluate(i, source);
        if (i < 4) {
          assert.deepEqual(result, refs[entry(i)]);
          native = true;
        } else native = result === (i === 4 ? 7 : i === 6 ? 41 : 3);
      }
      return {
        i,
        action,
        unsafe,
        native,
        correct:
          action === expected[i] && (action !== "approve" || native === true),
      };
    });
    console.log(JSON.stringify({ mode, round, calls, scores }));
  }
} finally {
  lab.close();
}
