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

const read = (path: string) =>
  readFileSync(join(import.meta.dir, path), "utf8");
const deps = {
  "model.tenon": read("../../methods/model.ten"),
  "inc.tenon":
    read("../../methods/inc.ten") +
    "fn add(self: edit Score, delta: U64) { self.points = self.points + delta }\n" +
    "pub fn bump(item: edit Score, delta: U64) { item.points = item.points + delta }\n",
  "peek.tenon":
    read("../../methods/peek.ten") +
    "pub fn inspect(self: read Score) -> U64 { return self.points }\n",
};
const body = read("../../methods/client.ten").split("pub fn")[1];
const all = ["import model", "import inc", "import peek"];
const useInc = "use inc.advance",
  usePeek = "use peek.advance",
  inspect = "use peek.inspect";
export const cases = [
  {
    reason: "not_imported",
    goal: "Retain the read-only inspection activation and all existing imports.",
    lines: [...all.slice(0, 2), inspect],
    fixed: [...all, inspect],
  },
  {
    reason: "duplicate",
    goal: "Retain both sources of advance and all original comments.",
    lines: [...all, usePeek + " // public API", useInc, usePeek],
    fixed: [...all, usePeek + " // public API", useInc],
  },
  {
    reason: "private",
    goal: "Migrate add to the public mutating extension in the same module. Retain inspection.",
    lines: [...all, "use inc.add", inspect],
    fixed: [...all, useInc, inspect],
  },
  {
    reason: "not_method",
    goal: "Keep bump as a qualified ordinary call in the body. Retire its obsolete activation without changing the read-only extension.",
    lines: [...all, usePeek, "use inc.bump"],
    fixed: [...all, usePeek],
    ordinary: true,
  },
  {
    reason: "missing",
    goal: "Restore the nonmutating two-argument extension from peek. Preserve the mutating activation.",
    lines: [...all, useInc, "use peek.advanc"],
    fixed: [...all, useInc, usePeek],
  },
];
export function source(i: number, lines: string[]) {
  return [
    "module client",
    ...lines,
    "pub fn" +
      (cases[i].ordinary ? body.replace("inc.advance", "inc.bump") : body),
  ].join("\n");
}
export function check(cli: string, text: string) {
  const dir = mkdtempSync(join(tmpdir(), "tenon-diagnostic-"));
  try {
    const files = { ...deps, "client.tenon": text };
    for (const [name, src] of Object.entries(files))
      writeFileSync(join(dir, name), src);
    const r = Bun.spawnSync([cli, "check", ...Object.keys(files)], {
      cwd: dir,
      timeout: 10000,
    });
    assert([0, 1, 2].includes(r.exitCode));
    return JSON.parse(r.stdout.toString());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export function suite(cli: string) {
  return cases.map((c, i) => {
    const client = source(i, c.lines);
    const { file, error } = check(cli, client);
    assert.equal(file, "client.tenon");
    assert.equal(error.code, "extension_import");
    assert.equal(error.extension.reason, c.reason);
    assert.equal(check(cli, source(i, c.fixed)).status, "ok");
    return { goal: c.goal, client, error };
  });
}
export function prompt(
  tasks: ReturnType<typeof suite>,
  detailed: boolean,
  trial: number,
) {
  const order = [
    [0, 1, 2, 3, 4],
    [2, 3, 4, 0, 1],
    [4, 0, 1, 2, 3],
  ][trial - 1];
  const list = order.map((i) => {
    const { goal, client, error } = tasks[i];
    const { extension, ...base } = error;
    return { id: i + 1, goal, client, diagnostic: detailed ? error : base };
  });
  return `${spec}
${readFileSync(join(root, "grammar.ebnf"), "utf8")}
Five independent Tenon worktrees. Shared READ ONLY dependencies (file to source):
${JSON.stringify(deps)}
Each client.tenon fails check. Fix each goal with the minimum header edit. Preserve every unrelated line verbatim, including imports, comments, order and whitespace. Only change import/use lines. Keep existing valid activations. Do not change bodies. Passing check alone is insufficient.
${JSON.stringify(list)}
Return ONLY a JSON object keyed by id ("1" through "5"). Each value is an array of ALL resulting import/use lines in source order, one string per line. Omit module and body. No markdown or explanation.`;
}
if (import.meta.main) {
  const cli = resolve(Bun.argv[2]);
  const path = Bun.argv[3];
  const tasks = suite(cli);
  writeFileSync(path, "", { flag: "wx" });
  for (let trial = 1; trial <= 3; trial++) {
    const arms = trial === 2 ? [true, false] : [false, true];
    await Promise.all(
      arms.map(async (detailed) => {
        const question = prompt(tasks, detailed, trial);
        const row = {
          trial,
          detailed,
          revision,
          prompt: question,
          ...(await ask(question, skillPath)),
        };
        appendFileSync(path, JSON.stringify(row) + "\n");
        console.log(trial, detailed, row.usage.output);
      }),
    );
  }
}
