import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { prompt } from "./trial";
import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
export const rows = (path: string) =>
  readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
export const repair = (answer: string, error: unknown) =>
  prompt +
  "\nYour previous JSON answer:\n" +
  answer +
  "\nCompiler diagnostic:\n" +
  JSON.stringify(error) +
  "\nRepair the answer. Return only the full JSON object.";
if (import.meta.main) {
  const [input, output, old, current] = Bun.argv.slice(2);
  assert(input && output && old && current);
  const cwd = mkdtempSync(join(tmpdir(), "tenon-repair-"));
  try {
    for (const [variant, cli] of [
      ["original", old],
      ["updated", current],
    ]) {
      const history = existsSync(output) ? rows(output) : [];
      await Promise.all(
        rows(input).map(async (row) => {
          assert.deepEqual(row.revision, revision);
          assert.equal(row.prompt, prompt);
          if (history.some((h) => h.variant === variant && h.trial === row.trial)) return;
          const path = join(cwd, row.trial + ".tenon");
          writeFileSync(path, JSON.parse(row.answer).source);
          const r = Bun.spawnSync([resolve(cli), "check", path], { env: { PATH: "" } });
          assert.equal(r.exitCode, 1);
          const error = JSON.parse(r.stdout.toString()).error;
          const question = repair(row.answer, error);
          const answer = await ask(question, skillPath);
          appendFileSync(
            output,
            JSON.stringify({ trial: row.trial, revision, variant, error, question, ...answer }) +
              "\n",
          );
          console.log(variant, row.trial, answer.usage);
        }),
      );
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
