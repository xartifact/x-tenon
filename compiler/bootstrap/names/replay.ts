import { prompt } from "./trial";
import { replayPrompt } from "../../agent/archive";
import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  existsSync,
} from "node:fs";
const root = import.meta.dir;
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const read = (name: string) => readFileSync(join(root, name), "utf8");
const rows = (name: string) =>
  read(name)
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
const original = read("names.ten");
const start = original.indexOf("{", original.indexOf("fn find(")) + 1;
const end = original.indexOf("\n}", start);
const dir = mkdtempSync(join(tmpdir(), "tenon-names-"));
const source = join(dir, "names.ten");
function test(row: any, question: string) {
  assert.deepEqual(
    [row.provider, row.model, row.thinking, row.loaded, row.prompt],
    ["x-herald", "Small", "high", true, replayPrompt(row.revision, question)],
  );
  let body;
  try {
    body = JSON.parse(row.answer).body;
  } catch {
    return { format: "expected JSON" };
  }
  if (
    typeof body !== "string" ||
    /["/]|\bfn\b/.test(body) ||
    [...body.matchAll(/([\w.]+)\s*\(/g)].some(
      ([_, name]) =>
        ![
          "len",
          "offset",
          "lexer.tokenEnd",
          "slice",
          "less",
          "header.equal",
        ].includes(name),
    )
  )
    return { format: "only the requested body and helpers" };
  writeFileSync(
    source,
    original.slice(0, start) + "\n" + body + original.slice(end),
  );
  const check = Bun.spawnSync(
    [
      cli,
      "check",
      join(root, "../lexer.ten"),
      join(root, "../header/header.ten"),
      source,
    ],
    { timeout: 10000 },
  );
  if (check.exitCode !== 0) {
    const { error } = JSON.parse(check.stdout.toString());
    return {
      error,
      bodyLine: error.line - original.slice(0, start).split("\n").length,
    };
  }
  const p = Bun.spawnSync(
    ["bash", join(root, "run.sh"), "--test-only", source],
    { timeout: 90000 },
  );
  const stderr = p.stderr.toString();
  if (p.exitCode !== 0) {
    const mismatch = stderr.match(
      /assertion .*failed: .*?\n\s*left: \d+\n\s*right: \d+/,
    );
    if (mismatch) return { mismatch: mismatch[0] };
    if (/tenon: /.test(stderr))
      return { trap: stderr.split("tenon: ").at(-1)?.trim() };
    throw Error(stderr.slice(-500));
  }
  assert(
    stderr.includes(
      "726 first-position probes, 176 seed comparisons plus duplicate module",
    ),
  );
  return null;
}
try {
  const raw = rows("raw.jsonl");
  assert.deepEqual(
    raw.map((r) => r.trial),
    [1, 2, 3],
  );
  const path = join(root, "repairs.jsonl");
  const repairs = existsSync(path) ? rows("repairs.jsonl") : [];
  let i = 0;
  for (const row of raw) {
    const failure = test(row, prompt);
    console.log(JSON.stringify({ trial: row.trial, round: 1, failure }));
    if (!failure) continue;
    const question =
      prompt +
      "\nYour answer:\n" +
      row.answer +
      "\nFirst failure (left is actual, right expected):\n" +
      JSON.stringify(failure) +
      "\nReturn only the repaired JSON.";
    if (Bun.argv.includes("--repair") && !repairs[i]) {
      const fix = {
        trial: row.trial,
        revision,
        prompt: question,
        ...(await ask(question, skillPath)),
      };
      appendFileSync(path, JSON.stringify(fix) + "\n");
      repairs.push(fix);
    }
    const fix = repairs[i++];
    assert.equal(fix.trial, row.trial);
    console.log(
      JSON.stringify({
        trial: row.trial,
        round: 2,
        failure: test(fix, question),
      }),
    );
  }
  assert.equal(i, repairs.length);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
