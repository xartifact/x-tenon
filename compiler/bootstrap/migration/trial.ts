import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../architecture/program/conformance/tasks";
import {
  appendFileSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const read = (name: string) =>
  readFileSync(
    join(import.meta.dir, "../../methods/" + name + ".ten"),
    "utf8",
  );
const deps = {
  model: read("model"),
  inc:
    read("inc") +
    `fn add(self: edit Score, delta: U64) { self.points = self.points + delta }
pub fn bump(item: edit Score, delta: U64) { item.points = item.points + delta }
pub fn replace(self: edit Score, delta: U64) { self.points = delta }
`,
  peek:
    read("peek") +
    `pub fn inspect(self: read Score) -> U64 { return self.points }
`,
};
export const original = {
  client: `module client
import model
import inc
import peek
use inc.add
use peek.advance // external contract
pub fn score(base: U64, delta: U64) -> U64 {
    var s = Score(11, base)
    edit s.add(delta)
    return peek.advance(s, 2) + model.readRank(s)
}
`,
  report: `module report
import model
use inc.add
use inc.add
pub fn total(base: U64, delta: U64) -> U64 {
    var s = Score(7, base)
    inc.add(edit s, delta)
    return model.readRank(s)
}
`,
};
export type Files = typeof original;
export const gold: Files = {
  client: original.client
    .replace("use inc.add", "use inc.advance")
    .replace("edit s.add(delta)", "inc.advance(edit s, delta)"),
  report: original.report
    .replace("use inc.add\nuse inc.add", "import inc\nuse inc.advance")
    .replace("inc.add(", "inc.advance("),
};
export function run(cli: string, files: Files, probe?: string) {
  const dir = mkdtempSync(join(tmpdir(), "tenon-migrate-"));
  try {
    const sources = {
      ...deps,
      client: files.client,
      report: files.report,
      ...(probe ? { probe } : {}),
    };
    const names = Object.entries(sources).map(([key, text]) => {
      writeFileSync(join(dir, key + ".tenon"), text);
      return key + ".tenon";
    });
    const args = probe
      ? [
          "build",
          ...names,
          "--entry",
          "probe.start",
          "--profile",
          "release",
          "-o",
          "app",
        ]
      : ["check", ...names];
    const r = Bun.spawnSync([cli, ...args], { cwd: dir, timeout: 20000 });
    assert([0, 1, 2].includes(r.exitCode), r.stdout.toString().slice(0, 300));
    const { file, error } = JSON.parse(r.stdout.toString());
    if (error) return { file, error };
    if (!probe) return {};
    const p = Bun.spawnSync([join(dir, "app")], {
      cwd: dir,
      env: {},
      timeout: 3000,
    });
    return {
      exit: p.exitCode,
      stdout: p.stdout.toString(),
      stderr: p.stderr.toString(),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export function prompt(cli: string, detailed: boolean, full: boolean) {
  const { file, error } = run(cli, original);
  assert.equal(error.extension.reason, "private");
  const { extension, ...base } = error;
  const context = full
    ? deps
    : Object.fromEntries(
        Object.entries(deps).map(([name, text]) => [
          name,
          text.replace(/^((?:pub )?fn [^{]+)\{.*$/gm, "$1").trim(),
        ]),
      );
  return `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Migrate two editable Tenon modules after inc.add became private. First compiler failure only:
${JSON.stringify({ file, error: detailed ? error : base })}
Read-only dependency ${full ? "sources" : "declarations (function bodies omitted)"}:
${JSON.stringify(context)}
Editable files:
${JSON.stringify(original)}
Both modules must directly import inc, activate its public replacement method for adding delta to existing points exactly once, and use it instead of add. The replacement has the same name as the read-only extension from peek. Preserve the peek activation, comment and qualified read call. Preserve public signatures, all other lines and behavior for arbitrary inputs. Correct all additional errors including any created by migration. No edits to dependencies, no extra helpers, statements or I/O. Hidden callers will check the public API and results.
Return ONLY one JSON object with keys "client" and "report". Values are complete replacement sources as strings. No markdown or explanation.`;
}
if (import.meta.main) {
  const cli = resolve(Bun.argv[2]);
  const path = Bun.argv[3];
  assert.deepEqual(run(cli, gold), {});
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const arms = [
      [false, false],
      [true, true],
      [true, false],
      [false, true],
    ];
    if (trial === 2) arms.reverse();
    if (trial === 3) arms.push(...arms.splice(0, 2));
    for (let i = 0; i < 4; i += 2) {
      await Promise.all(
        arms.slice(i, i + 2).map(async ([detailed, full]) => {
          const question = prompt(cli, detailed, full);
          const row = {
            trial,
            detailed,
            full,
            revision,
            prompt: question,
            ...(await ask(question, skillPath)),
          };
          appendFileSync(path, JSON.stringify(row) + "\n");
          console.log(trial, detailed, full, row.usage.output);
        }),
      );
    }
  }
}
