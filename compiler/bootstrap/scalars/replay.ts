import { prompt as rangePrompt } from "../ranges/trial";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  existsSync,
  appendFileSync,
} from "node:fs";
import { prompt as scalarPrompt } from "./trial";
import { prompt as branchPrompt } from "../branches/trial";
import { prompt as accessPrompt } from "../access/trial";
import { bundle } from "../links/pack";
import { replayPrompt } from "../../agent/archive";
import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";

const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const access = Bun.argv.includes("--access");
const branches = Bun.argv.includes("--branches");
const ranges = Bun.argv.includes("--ranges");
const prompt = ranges
  ? rangePrompt
  : branches
    ? branchPrompt
    : access
      ? accessPrompt
      : scalarPrompt;
const root = ranges
  ? join(import.meta.dir, "../ranges")
  : branches
    ? join(import.meta.dir, "../branches")
    : access
      ? join(import.meta.dir, "../access")
      : import.meta.dir;
const dir = mkdtempSync(join(tmpdir(), "tenon-scalars-"));
const modules = [
  "lexer",
  "header/header",
  "names/names",
  "tree/tree",
  "expr/expr",
  "exports/exports",
  "blocks/blocks",
  "bindings/bindings",
  "links/links",
  "scalars/scalars",
];
const all = modules.map((n) => readFileSync(join(root, "..", n + ".ten")));
const files = modules.map((n) => n.split("/").pop() + ".ten");
const src = all.at(-1)!.toString();
const begin =
  src.indexOf(
    "{",
    src.indexOf(
      ranges
        ? "fn overlaps("
        : branches
          ? "fn loopIssue("
          : access
            ? "fn permission("
            : "fn binary(",
    ),
  ) + 1;
const end = src.indexOf("\n}", begin);
let probes = "pub fn probe() -> U64 {\n";
let count = 0;
const decisions: unknown[] = [];
if (ranges) {
  for (let lo = 0; lo <= 5; lo++)
    for (let hi = 0; hi <= 5; hi++)
      for (let index = 0; index <= 6; index++) {
        if (hi && lo > hi) continue;
        const expected =
          !lo || !hi || (lo !== hi && (!index || (lo <= index && index < hi)));
        decisions.push({ lo, hi, index, expected });
        probes +=
          "if overlaps(" +
          [lo, hi, index].join(",") +
          ") != " +
          expected +
          " {return " +
          ++count +
          "}\n";
      }
} else if (branches) {
  for (const kind of [0, 1, 2, 3])
    for (const outside of [false, true])
      for (const repeats of [false, true])
        for (const borrowed of [false, true]) {
          const expected =
            outside && repeats
              ? kind === 1
                ? 22
                : kind === 2 && borrowed
                  ? 2
                  : 0
              : 0;
          decisions.push({ kind, outside, repeats, borrowed, expected });
          probes +=
            "if loopIssue(" +
            [kind, outside, repeats, borrowed].join(",") +
            ") != " +
            expected +
            " {return " +
            ++count +
            "}\n";
        }
} else if (access) {
  for (const expected of [1, 2, 3])
    for (const supplied of [0, 1, 2, 3])
      for (const binding of [0, 4, 5, 6, 7, 14]) {
        const result =
          expected !== supplied && !(expected === 1 && supplied === 0)
            ? 18
            : expected === 1
              ? 0
              : binding === 0
                ? 2
                : expected === 2
                  ? [7, 14].includes(binding)
                    ? 0
                    : 14
                  : [4, 14].includes(binding)
                    ? 0
                    : 19;
        probes +=
          "if permission(" +
          [expected, supplied, binding].join(",") +
          ") != " +
          result +
          " {return " +
          ++count +
          "}\n";
      }
} else
  for (const kind of [5, 6])
    for (const left of [1, 2, 3, 4])
      for (const right of [1, 2, 3, 4])
        for (const equality of [false, true]) {
          const expected =
            kind === 5
              ? left !== 1
                ? 5
                : right !== 1
                  ? 6
                  : 1
              : left !== 1 && !(left === 2 && equality)
                ? 7
                : left !== right
                  ? 6
                  : 2;
          probes +=
            "if binary(" +
            [kind, left, right, equality].join(",") +
            ") != " +
            expected +
            " {return " +
            ++count +
            "}\n";
        }
probes += "return 0\n}";
function build(code: string, entry: string) {
  writeFileSync(join(dir, "scalars.ten"), code + "\n" + probes);
  const r = Bun.spawnSync(
    [
      cli,
      "build",
      ...files,
      "--entry",
      "scalars." + entry,
      "--profile",
      "release",
      "-o",
      entry,
    ],
    { cwd: dir, timeout: 20000 },
  );
  if (r.exitCode === 0) return null;
  assert.ok([1, 2].includes(r.exitCode), r.stderr.toString());
  return JSON.parse(r.stdout.toString()).error;
}
function run(entry: string) {
  return Bun.spawnSync([join(dir, entry), join(dir, "input")], {
    cwd: dir,
    timeout: 5000,
  });
}
const rows = (path: string) =>
  readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
try {
  all.forEach((data, i) => writeFileSync(join(dir, files[i]), data));
  writeFileSync(join(dir, "input"), bundle(all).bytes);
  assert.equal(build(src, "probe"), null);
  assert.equal(run("probe").exitCode, 0);
  assert.equal(build(src, "start"), null);
  const reference = run("start");
  assert.equal(reference.exitCode, 0);
  assert.ok(reference.stdout.length > 0 && reference.stdout.length % 17 === 0);
  function grade(r: any, question: string) {
    assert.deepEqual(
      [r.provider, r.model, r.thinking, r.loaded, r.prompt],
      ["x-herald", "Small", "high", true, replayPrompt(r.revision, question)],
    );
    let body;
    try {
      body = JSON.parse(r.answer).body;
    } catch {
      return { format: "JSON" };
    }
    if (typeof body !== "string" || /["/()]|\bfn\b/.test(body))
      return { format: "only body without helpers" };
    const code = src.slice(0, begin) + "\n" + body + src.slice(end);
    const error = build(code, "probe");
    if (error) return { error };
    const probe = run("probe");
    if (probe.exitCode !== 0)
      return {
        failedProbe: probe.exitCode,
        decision: decisions[probe.exitCode - 1],
        stderr: probe.stderr.toString(),
      };
    assert.equal(build(code, "start"), null);
    const self = run("start");
    if (
      self.exitCode !== 0 ||
      !self.stdout.equals(reference.stdout) ||
      self.stderr.length
    )
      return { selfHostMismatch: true, exit: self.exitCode };
    return null;
  }
  const raw = rows(join(root, "raw.jsonl"));
  assert.deepEqual(
    raw.map((r) => r.trial),
    [1, 2, 3],
  );
  const path = join(root, "repairs.jsonl");
  const fixes = existsSync(path) ? rows(path) : [];
  let index = 0;
  for (const r of raw) {
    const failure = grade(r, prompt);
    const info = { trial: r.trial, probes: count, modules: all.length };
    console.log(JSON.stringify({ ...info, round: 1, failure }));
    if (!failure) continue;
    const question =
      prompt +
      "\nYour answer:\n" +
      r.answer +
      "\nFirst native failure:\n" +
      JSON.stringify(failure) +
      "\nRepair your answer. Return ONLY the requested JSON.";
    if (!fixes[index] && Bun.argv.includes("--repair")) {
      const fix = {
        trial: r.trial,
        revision,
        prompt: question,
        ...(await ask(question, skillPath)),
      };
      appendFileSync(path, JSON.stringify(fix) + "\n");
      fixes.push(fix);
    }
    const fix = fixes[index++];
    assert.equal(fix.trial, r.trial);
    console.log(
      JSON.stringify({ ...info, round: 2, failure: grade(fix, question) }),
    );
  }
  assert.equal(index, fixes.length);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
