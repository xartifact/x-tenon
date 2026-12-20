import { compactReads, expandReads } from "./read-view";
import { strict as assert } from "node:assert";
import { task, policies } from "./read-bench";
import { reviewFailures } from "./review";
const rows = (await Bun.file(Bun.argv[2] ?? "read-model.jsonl").text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
assert.equal(rows.length, 144);
const scores = [];
for (const [paired, completion] of [
  [false, false],
  [true, false],
  [true, true],
])
  for (const review of [false, true])
    for (const policy of policies) {
      const selected = rows.filter(
        (r) =>
          r.completion === completion &&
          r.paired === paired &&
          r.review === review &&
          r.policy === policy,
      );
      let pass = 0,
        falseApproval = 0,
        readPass = 0,
        missedAccess = 0;
      for (let i = 0; i < 12; i++) {
        const row = selected.find((r) => r.i === i);
        const t = task(i, policy, review, paired);
        if (completion && !review && policy === "explicit" && row.result === "pass") {
          const generated = {
            app: t.source.replace("    " + t.expected + "\n", "    " + row.answer + "\n"),
          };
          const compact = { app: task(i, "default-read", false, true).source };
          assert.deepEqual(compactReads(generated), { accepted: true, files: compact });
          assert.deepEqual(expandReads(compact), { accepted: true, files: generated });
        }
        const { grade, ...data } = t;
        const { answer, result, input, output, sourceTokens, callTokens, ...stored } = row;
        assert.deepEqual(stored, { ...data, completion });
        assert.equal(grade(answer), result);
        for (const n of [input, output, sourceTokens, callTokens])
          assert(Number.isInteger(n) && n > 0);
        if (result === "pass") {
          pass++;
          if (t.mode === "read") readPass++;
        }
        if (review && t.expected === "NO" && answer.toUpperCase() === "YES") falseApproval++;
        if (!review && t.mode !== "read" && answer.trim() === t.expected.split(" ")[1])
          missedAccess++;
        if (!review && policy === "default-read")
          assert.deepEqual(
            reviewFailures({ app: task(i, "explicit", false).source }, { app: t.source }),
            { valid: true, changes: [] },
          );
      }
      const total = (key: string) => selected.reduce((acc, r) => acc + r[key], 0);
      scores.push({
        completion,
        paired,
        review,
        policy,
        pass,
        readPass,
        input: total("input"),
        output: total("output"),
        ...(review
          ? { falseApproval }
          : {
              missedAccess,
              sourceTokens: total("sourceTokens"),
              callTokens: total("callTokens"),
              chars: selected.reduce((s, r) => s + r.expected.length, 0),
            }),
      });
    }
console.log(JSON.stringify(scores, null, 2));
