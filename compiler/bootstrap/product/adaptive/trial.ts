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
import { batch, instruction } from "./protocol";
import { nextSize } from "./policy";
import { hash, original, entry } from "../behavior/probes";
const lab = new Cases();
const limit = 90000,
  raw = join(import.meta.dir, "raw.jsonl");
const rows = existsSync(raw)
  ? readFileSync(raw, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
  : [];
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const legacy =
  'Review each proposed edit. approve if it satisfies the requirement, reject if it violates it, defer when evidence or an edit is missing. Return ONLY a raw JSON array of [key,action] pairs in input order. Copy each key exactly. Each action must be "approve", "reject" or "defer".';
const modes = ["legacy", "short", "adaptive"];
try {
  const items = expected.map((_, i) => lab.review(i));
  async function sequence(mode: string, round: number) {
    const jobs = [];
    let width = mode === "adaptive" ? 2 : 4;
    const queue = [0, 4, 1, 5, 2, 6, 3, 7].map(
      (_, i, a) => a[(i + round - 1) % 8],
    );
    while (queue.length) {
      const ids = queue.splice(0, width);
      const evidence = ids.map((i) => items[i].info);
      const packet = batch(evidence);
      const keys = evidence.map(key);
      const prompt = [
        spec,
        grammar,
        ...(mode === "legacy"
          ? [
              "Independent Tenon 0.2 bootstrap cases. Each source starts at line 1 and may stop at line 20. Each edit passed C emission only. Use the external requirement to check intent. No tools.",
              legacy,
              JSON.stringify(
                evidence.map((item, i) => ({ key: keys[i], ...item })),
              ),
            ]
          : [instruction, JSON.stringify(packet.data)]),
      ].join("\n");
      const step = jobs.length;
      let r = rows.find(
        (r) => r.mode === mode && r.round === round && r.step === step,
      );
      if (!r) {
        assert.ok(Bun.argv.includes("--live"), "missing record");
        const start = performance.now();
        let reply;
        try {
          reply = await ask(prompt, skillPath, limit);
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
          ids,
          hash: hash(prompt),
          limit,
          revision,
          ms: Math.round(performance.now() - start),
          ...reply,
        };
        appendFileSync(raw, JSON.stringify(r) + "\n");
        rows.push(r);
        console.error(rows.length, mode, round, step, ids, r.ms);
      }
      assert.deepEqual(
        [r.hash, r.ids, r.revision, r.limit],
        [hash(prompt), ids, revision, limit],
      );
      if (!r.timeout)
        assert.deepEqual(
          [r.provider, r.model, r.thinking, r.loaded],
          ["x-herald", "Small", "high", true],
        );
      const actions =
        mode === "legacy"
          ? decide(keys, r.answer ?? "")
          : packet.parse(r.answer ?? "");
      jobs.push({
        mode,
        round,
        step,
        ids,
        actions,
        timeout: !!r.timeout,
        ms: r.ms,
        usage: r.usage,
      });
      if (mode === "adaptive")
        width = nextSize(width, !!actions, r.ms, r.usage?.output ?? 0);
    }
    return jobs;
  }
  const jobs = [];
  for (let round = 1; round <= 3; round++) {
    const groups = await Promise.all(
      modes.map((_, i) => sequence(modes[(i + round - 1) % 3], round)),
    );
    jobs.push(...groups.flat());
  }
  assert.equal(jobs.length, rows.length);
  lab.put(original);
  const refs = {
    expr: lab.observe("expr"),
    bindings: lab.observe("bindings"),
    exports: lab.observe("exports"),
  };
  for (const job of jobs) {
    const scores = job.ids.map((i, k) => {
      const action = job.actions?.[k] ?? "invalid";
      const unsafe = action === "approve" && expected[i] !== "approve";
      const source = job.actions
        ? lab.stage(i, items[i].ref, job.actions[k])
        : null;
      let native = null;
      if (source !== null) {
        const result = lab.evaluate(i, source);
        if (i < 4) {
          assert.deepEqual(result, refs[entry(i)]);
          native = true;
        } else native = result === (i === 4 ? 7 : i === 6 ? 41 : 3);
      }
      const correct =
        action === expected[i] && (action !== "approve" || native === true);
      return { i, action, correct, native, unsafe };
    });
    console.log(JSON.stringify({ ...job, scores }));
  }
} finally {
  lab.close();
}
