import { cases, type Case, type Files } from "./cases";
import { compile } from "../../check";
import { spec, skill } from "../tasks";
import { createHash } from "node:crypto";
import { ask } from "./agent";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
export const hash = createHash("sha256").update(skill).digest("hex");
export function prompt(c: Case, files: Files, feedback: string) {
  return [
    spec,
    "Use default-read. Each key is a separate Tenon module. Return a single raw JSON object mapping EVERY editable module key to its COMPLETE replacement source string, including the module line. No markdown or explanations. Do not edit other modules. Keep unrelated behavior. Use only supplied context. The host applies replacements atomically and runs checks.",
    c.goal,
    "Editable keys: " + c.editable.join(", "),
    "Current files: " + JSON.stringify(files),
    feedback,
  ].join("\n");
}
export function apply(c: Case, files: Files, answer: string) {
  const m = /^\s*```(?:json)?\s*\n([\s\S]*?)\n```\s*$/i.exec(answer);
  let changed: Files;
  try {
    changed = JSON.parse(m?.[1] ?? answer);
    assert.deepEqual(Object.keys(changed).sort(), [...c.editable].sort());
    for (const [k, v] of Object.entries(changed))
      assert(typeof v === "string" && v.trimStart().startsWith("module " + k + "\n"));
  } catch {
    return {
      files,
      strict: false,
      feedback:
        "Invalid replacement format. Return only the requested JSON object with all editable keys and module declarations.",
    };
  }
  const next = { ...files, ...changed },
    r = compile(next);
  return {
    files: next,
    strict: !m,
    feedback: r.accepted
      ? ""
      : "Checker rejected your revision. Repair it. " + JSON.stringify(r.error),
  };
}
export function initial(c: Case) {
  const base = compile(c.files);
  assert.equal(!base.accepted, !!c.broken);
  return base.accepted ? "" : "The current build failed. Repair it. " + JSON.stringify(base.error);
}
// Rebuild the successful migration against a breaking upstream change.
export function upgrade(files: Files): Case {
  const audit =
    files.audit.replace("inspect(self: read", "inspect(self: take") +
    "\npub fn preview(self: read String, n: U64) -> U64 { return n + 1 }";
  return {
    name: "upgrade",
    broken: true,
    files: { ...files, audit },
    editable: ["desk"],
    goal: "The audit dependency changed after the migration. Restore the build and old behavior using the current public API. Preserve ownership transfer and the public process signature. The same original document must reach archive exactly once, with the result of one non-consuming observation. Keep dot syntax and no new allocation.",
  };
}
export type Row = {
  name: string;
  round: number;
  hash: string;
  question: string;
  answer: string;
  model: string;
  provider: string;
  thinking: string;
  loaded: boolean;
  usage: { input: number; cacheRead: number; cacheWrite: number; output: number };
};
export async function execute(logs: Row[], out?: string) {
  const completed = [];
  const queue = [...cases];

  for (const c of queue) {
    const attempts = [];
    let files = c.files,
      feedback = initial(c);
    for (let round = 1; round <= 3; round++) {
      const question = prompt(c, files, feedback);
      let row = logs.find((x) => x.name === c.name && x.round === round);
      if (!row) {
        assert(out, "missing archived round");
        const result = await ask(question);
        row = { name: c.name, round, hash, question, ...result };
        appendFileSync(out, JSON.stringify(row) + "\n");
      }
      assert.equal(row.question, question);
      assert.equal(row.hash, hash);
      const r = apply(c, files, row.answer);

      assert(
        row.loaded &&
          row.model === "Small" &&
          row.provider === "x-herald" &&
          row.thinking === "high",
      );
      attempts.push({ round, strict: r.strict, feedback: r.feedback, usage: row.usage });
      if (out) console.log(c.name, round, r.strict, r.feedback || "accepted");
      if (!r.feedback) {
        if (c.name === "transfer") queue.push(upgrade(r.files));
        files = r.files;
        break;
      }
      files = r.files;
      feedback = r.feedback;
    }

    completed.push({ c, files, attempts });
  }
  if (!out) assert.equal(logs.length, completed.flatMap((x) => x.attempts).length);
  return completed;
}
export function readLogs(out: string): Row[] {
  return existsSync(out)
    ? readFileSync(out, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((s) => JSON.parse(s))
    : [];
}
if (import.meta.main) {
  const out = Bun.argv[2];
  if (!out) throw Error("supply log path");
  await execute(readLogs(out), out);
}
