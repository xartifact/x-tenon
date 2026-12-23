import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { replayPrompt } from "../../agent/archive";
import { original, gold, prompt, run, type Files } from "./trial";
const cli = resolve(Bun.argv[2]);
const rows = readFileSync(join(import.meta.dir, "raw.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const probes = [
  [0, 0, 0, 0],
  [11, 8, 9, 7],
  [60, 0, 0, 45],
  [1, 91, 51, 19],
].map(([a, b, c, d]) => ({
  source: `module probe import client import report pub fn start()->U64{return client.score(${a},${b})+report.total(${c},${d})}`,
  expected: a + b + 13 + c + d,
}));
const signature = (s: string) =>
  s
    .trim()
    .split("\n")
    .map((l) => l.trim().replace(/\s+/g, " "));
function unmodified(files: Files) {
  return (["client", "report"] as const).every((k) => {
    const allowed = signature(gold[k]);
    const old = signature(original[k]);
    const stable = old.filter((l) => allowed.includes(l));
    return (
      JSON.stringify(stable) ===
        JSON.stringify(signature(files[k]).filter((l) => stable.includes(l))) &&
      signature(files[k]).every((l) => old.includes(l) || allowed.includes(l))
    );
  });
}
function contract(files: Files) {
  return (["client", "report"] as const).every((k) => {
    const lines = signature(files[k]);
    const canonical = signature(gold[k]);
    // Imports may be inserted in either order, but public comments must be preserved.
    const sorted = (a: string[]) => [
      ...a.filter((l) => /^import /.test(l)).sort(),
      ...a.filter((l) => !/^import /.test(l)),
    ];
    return JSON.stringify(sorted(lines)) === JSON.stringify(sorted(canonical));
  });
}
function grade(files: Files) {
  const unrelated = !unmodified(files);
  const error = run(cli, files).error;
  if (error)
    return {
      compiled: false,
      unrelated,
      failure: error.extension?.reason ?? error.code,
    };
  const valid = contract(files);
  // Never execute arbitrary new statements, loops, I/O or literals from model answers.
  const safe = Object.values(files).every(
    (s) =>
      !/[\x00"']|\b(arg|read|stdout|stderr|while|release|setByte|panic)\b/.test(
        s,
      ),
  );
  if (!safe)
    return {
      compiled: true,
      unrelated,
      valid,
      behavior: "unexecuted",
      pass: false,
    };
  for (const probe of probes) {
    const r = run(cli, files, probe.source);
    if (r.error)
      return {
        compiled: true,
        unrelated,
        valid,
        behavior: "caller_rejected",
        code: r.error.code,
        pass: false,
      };
    if (r.exit !== probe.expected || r.stdout || r.stderr)
      return {
        compiled: true,
        unrelated,
        valid,
        behavior: "wrong_result",
        expected: probe.expected,
        actual: r.exit,
        pass: false,
      };
  }
  return {
    compiled: true,
    unrelated,
    valid,
    behavior: "ok",
    pass: valid && !unrelated,
  };
}
assert.equal(run(cli, original).error.extension.reason, "private");
assert.equal(
  run(cli, { ...original, client: gold.client }).error.extension.reason,
  "not_imported",
);
assert.equal(
  run(cli, {
    ...gold,
    report: original.report
      .replace("import model", "import model import inc")
      .replaceAll("inc.add", "inc.advance"),
  }).error.extension.reason,
  "duplicate",
);
assert.equal(
  run(cli, {
    ...gold,
    client: original.client
      .replace("inc.add", "inc.advance")
      .replace("s.add", "s.advance"),
  }).error.code,
  "ambiguous_method",
);
assert(grade(gold).pass);
assert.equal(
  grade({ ...gold, client: gold.client.replace("pub fn score", "fn score") })
    .behavior,
  "caller_rejected",
);
assert.equal(
  grade({
    ...gold,
    report: gold.report.replace("inc.advance(edit s", "inc.replace(edit s"),
  }).behavior,
  "wrong_result",
);
assert.equal(
  grade({
    ...gold,
    client: gold.client.replace("use peek.advance // external contract\n", ""),
  }).pass,
  false,
);
assert.equal(rows.length, 12);
for (const trial of [1, 2, 3])
  for (const detailed of [false, true])
    for (const full of [false, true]) {
      const found = rows.filter(
        (r) => r.trial === trial && r.detailed === detailed && r.full === full,
      );
      assert.equal(found.length, 1);
      const row = found[0];
      assert.deepEqual(
        [row.provider, row.model, row.thinking, row.loaded, row.prompt],
        [
          "x-herald",
          "Small",
          "high",
          true,
          replayPrompt(row.revision, prompt(cli, detailed, full)),
        ],
      );
      const fence = row.answer.match(
        /^\x60{3}json\r?\n([\s\S]*?)\r?\n\x60{3}\s*$/,
      );
      let files;
      try {
        files = JSON.parse(fence?.[1] ?? row.answer);
      } catch {
        files = null;
      }
      const usable =
        files &&
        Object.keys(files).sort().join(",") === "client,report" &&
        Object.values(files).every(
          (s) => typeof s === "string" && s.length <= 4096,
        );
      const result = usable ? grade(files) : { failure: "format" };
      console.log(
        JSON.stringify({
          trial,
          detailed,
          full,
          usage: row.usage,
          fenced: !!fence,
          ...result,
          strict: !fence && !!result.pass,
        }),
      );
    }
