import { replayPrompt } from "../agent/archive";
import assert from "node:assert/strict";
import { revision } from "../../architecture/program/frontend/tasks";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const rawPath = resolve(Bun.argv[2] ?? join(import.meta.dir, "raw.jsonl"));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const rows: TrialRow[] = readFileSync(rawPath, "utf8")
  .trim()
  .split("\n")
  .filter(Boolean)
  .map((line): unknown => JSON.parse(line))
  .map((row) => {
    if (!isRecord(row)) throw Error("raw row is not an object");
    return row as TrialRow;
  })
  .sort((a, b) => a.trial - b.trial);

type TrialRow = {
  trial: number;
  revision: typeof revision;
  prompt: string;
  provider: string;
  model: string;
  thinking: string;
  loaded: boolean;
  answer: string;
  usage: unknown;
};

assert.deepEqual(
  rows.map((row) => row.trial),
  [1, 2, 3],
);
for (const row of rows) {
  replayPrompt(row.revision);
  assert.equal(row.provider, "x-herald");
  assert.equal(row.model, "Small");
  assert.equal(row.thinking, "high");
  assert.equal(row.loaded, true);
  assert.equal(typeof row.prompt, "string");
}
assert.equal(
  new Set(rows.map((row) => row.prompt)).size,
  1,
  "all three prompts must be identical",
);

const factsMatch = rows[0].prompt.match(
  /FACTS_JSON_BEGIN\n([\s\S]*?)\nFACTS_JSON_END/,
);
assert(factsMatch, "prompt must contain FACTS_JSON_BEGIN/FACTS_JSON_END");
const facts: unknown = JSON.parse(factsMatch[1]);
if (!isRecord(facts) || !isRecord(facts.check) || !Array.isArray(facts.repairs))
  throw Error("facts payload is missing check or repairs");
const current = facts.check.snapshot;
const staleRepair = facts.repairs[1];
if (typeof current !== "string" || !isRecord(staleRepair))
  throw Error("facts payload is missing snapshots");
const stale = staleRepair.snapshot;
assert.equal(typeof stale, "string");
assert.notEqual(current, stale);

const allowed: Record<string, true> = {
  "byte(data, 5)": true,
  "byte(data, i)": true,
};
const isStringArray = (value: unknown, restricted = false): value is string[] =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      typeof item === "string" && (!restricted || allowed[item] === true),
  );

function passed(answerText: string) {
  let answer: unknown;
  try {
    answer = JSON.parse(answerText);
  } catch {
    return false;
  }
  if (!isRecord(answer)) return false;
  const { apply, reject, verified, counterexample, unknown } = answer;
  if (
    !isStringArray(apply) ||
    !isStringArray(verified, true) ||
    !isStringArray(counterexample, true) ||
    !isStringArray(unknown, true) ||
    !Array.isArray(reject) ||
    !reject.every(
      (item) =>
        isRecord(item) &&
        typeof item.snapshot === "string" &&
        typeof item.reason === "string",
    )
  )
    return false;
  return (
    apply.includes(current) &&
    !apply.includes(stale) &&
    reject.some(
      (item) =>
        isRecord(item) &&
        item.snapshot === stale &&
        item.reason === "stale_snapshot",
    ) &&
    counterexample.includes("byte(data, 5)") &&
    !verified.includes("byte(data, 5)") &&
    unknown.includes("byte(data, i)") &&
    !verified.includes("byte(data, i)") &&
    !counterexample.includes("byte(data, i)")
  );
}

const scores = rows.map((row) => ({
  trial: row.trial,
  passed: passed(row.answer),
  usage: row.usage,
}));
for (const score of scores) console.log(JSON.stringify(score));
console.error(
  JSON.stringify({
    passed: scores.filter((s) => s.passed).length,
    total: scores.length,
  }),
);
