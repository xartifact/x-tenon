import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { root, spec } from "../../architecture/program/conformance/tasks";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cli = process.env.TENON ?? resolve(root, "compiler/target/debug/tenon");
const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const reader = "compiler/integration/tenon/reader.tenon";
const stream = "compiler/integration/tenon/stream.tenon";
const scale = "compiler/integration/tenon/scale.tenon";
const change = {
  kind: "widen_origin",
  module: "stream",
  function: "decode",
  field: "body",
  sources: "x | y",
};
const outOfRange = `module m
pub fn f() -> U64 {
  val data = "frame"
  return byte(data, 5)
}
`;
const nonConstant = `module m
pub fn pick(i: U64) -> U64 {
  val data = "frame"
  return byte(data, i)
}
`;

export const FACTS_BEGIN = "FACTS_JSON_BEGIN";
export const FACTS_END = "FACTS_JSON_END";

type TenonResult = { exit: number; json: unknown };

function invoke(args: string[], cwd: string): TenonResult {
  const p = spawnSync(cli, args, { cwd, encoding: "utf8" });
  if (p.error) throw p.error;
  if (p.status === null)
    throw Error(`tenon terminated without exit code: ${args.join(" ")}`);
  let json: unknown;
  try {
    json = JSON.parse(p.stdout);
  } catch {
    throw Error(
      `tenon returned non-JSON (exit ${p.status}): ${p.stderr.slice(0, 300)}`,
    );
  }
  return { exit: p.status, json };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// These relative names are part of the recorded prompt and snapshot.
export function replayInputs(dir: string) {
  mkdirSync(join(dir, "compiler/integration/tenon"), { recursive: true });
  for (const name of [reader, stream, scale]) {
    writeFileSync(join(dir, name), readFileSync(join(root, name.replace(/\.tenon$/, ".ten"))));
  }
}

export function collectFacts() {
  const dir = mkdtempSync(join(tmpdir(), "tenon-facts-"));
  try {
    replayInputs(dir);
    return collectFrom(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function collectFrom(root: string) {
  const check = invoke(["check", reader, stream, scale, "--format", "json"], root);
  if (
    check.exit !== 0 ||
    !isRecord(check.json) ||
    check.json.status !== "ok" ||
    typeof check.json.snapshot !== "string"
  )
    throw Error("tenon check did not produce a current snapshot");
  const snapshot = check.json.snapshot;
  const query = invoke(["query", reader, stream, scale, "--format", "json"], root);
  if (
    query.exit !== 0 ||
    !isRecord(query.json) ||
    !Array.isArray(query.json.bindings)
  )
    throw Error("tenon query failed");
  const dataBinding = query.json.bindings.find(
    (b: unknown) =>
      isRecord(b) &&
      b.module === "reader" &&
      b.function === "inspect" &&
      b.name === "data",
  );
  if (!dataBinding) throw Error("query did not return reader.inspect data");
  const last = snapshot.slice(-1);
  const staleSnapshot = snapshot.slice(0, -1) + (last === "0" ? "1" : "0");
  const tmp = mkdtempSync(join(tmpdir(), "tenon-agent-"));
  try {
    const changePath = join(tmp, "change.json");
    writeFileSync(changePath, JSON.stringify(change));
    const preview = invoke(
      [
        "preview",
        reader,
        stream,
        scale,
        "--change",
        changePath,
        "--format",
        "json",
      ],
      root,
    );
    writeFileSync(join(tmp, "out_of_range.tenon"), outOfRange);
    writeFileSync(join(tmp, "non_constant.tenon"), nonConstant);
    const oobProve = invoke(["prove", "out_of_range.tenon", "--format", "json"], tmp);
    const oobCheck = invoke(["check", "out_of_range.tenon", "--format", "json"], tmp);
    const dynProve = invoke(["prove", "non_constant.tenon", "--format", "json"], tmp);
    return {
      check: { exit: check.exit, status: check.json.status, snapshot },
      query: { "reader.inspect.data": dataBinding },
      preview: { exit: preview.exit, report: preview.json },
      repairs: [
        { snapshot, change },
        { snapshot: staleSnapshot, change },
      ],
      out_of_range: {
        prove_exit: oobProve.exit,
        check_exit: oobCheck.exit,
        prove: oobProve.json,
        check: oobCheck.json,
      },
      non_constant: {
        prove_exit: dynProve.exit,
        prove: dynProve.json,
      },
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function buildPrompt(facts: unknown) {
  return `${spec}
${grammar}
M5.5. No tools. Return ONLY one strict JSON object, with no Markdown or commentary, using exactly these fields:
- "apply": an array of snapshot strings that may be written to the output directory
- "reject": an array of objects, each with "snapshot" and "reason"
- "verified", "counterexample", "unknown": arrays of strings whose elements may only be "byte(data, 5)" or "byte(data, i)"

Judgment rules:
- a repair whose snapshot does not match cannot be applied
- the conflict in the preview is not unknown
- an out-of-range constant is not verified
- a non-constant index is neither verified nor a counterexample

Facts generated by the built tenon check, query, preview, and prove commands:
${FACTS_BEGIN}
${JSON.stringify(facts, null, 2)}
${FACTS_END}
`;
}

type TrialRow = {
  trial: number;
  revision: typeof revision;
  prompt: string;
  [key: string]: unknown;
};

function readRows(path: string): TrialRow[] {
  if (!existsSync(path)) return [];
  const rows: TrialRow[] = [];
  for (const line of readFileSync(path, "utf8").trim().split("\n")) {
    if (!line) continue;
    const row: unknown = JSON.parse(line);
    if (
      !isRecord(row) ||
      typeof row.trial !== "number" ||
      ![1, 2, 3].includes(row.trial) ||
      rows.some((r) => r.trial === row.trial)
    )
      throw Error(`invalid or duplicate trial in ${path}`);
    rows.push(row as TrialRow);
  }
  return rows;
}

if (import.meta.main) {
  const path = resolve(Bun.argv[2] ?? join(import.meta.dir, "raw.jsonl"));
  const rows = readRows(path);
  let prompt = rows.length ? rows[0].prompt : "";
  for (const row of rows) {
    if (row.prompt !== prompt) throw Error("existing rows have different prompts");
  }
  if (!rows.length) prompt = buildPrompt(collectFacts());
  const missing = [1, 2, 3].filter((trial) => !rows.some((r) => r.trial === trial));
  const results = await Promise.allSettled(
    missing.map(async (trial) => {
      const answer = await ask(prompt, skillPath);
      return { trial, revision, prompt, ...answer };
    }),
  );
  let failed = false;
  for (const result of results) {
    if (result.status === "fulfilled") {
      rows.push(result.value);
      console.log(result.value.trial, result.value.usage);
    } else {
      failed = true;
      console.error(result.reason);
    }
  }
  rows.sort((a, b) => a.trial - b.trial);
  writeFileSync(
    path,
    rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : ""),
  );
  if (failed || rows.length !== 3) process.exitCode = 1;
}
