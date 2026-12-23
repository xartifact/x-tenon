import { replayPrompt } from "../agent/archive";
import { run } from "../../architecture/program/run";
import {
  reader,
  stream,
  scale,
} from "../../architecture/program/linking/tasks";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkFiles } from "../../architecture/program/frontend/check";
import { prompt, source } from "./trial";
import { repair, check } from "./repair";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
async function rows(file: string) {
  const data = (await Bun.file(file).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .sort((a, b) => a.trial - b.trial);
  for (const r of data) {
    replayPrompt(r.revision);
    assert(
      r.loaded &&
        r.provider === "x-herald" &&
        r.model === "Small" &&
        r.thinking === "high",
    );
  }
  return data;
}
const trials = await rows(Bun.argv[3] ?? "methods/raw.jsonl");
const fixes = await rows(Bun.argv[4] ?? "methods/repairs.jsonl");
assert.deepEqual(
  trials.map((r) => r.trial),
  [1, 2, 3],
);
assert.deepEqual(
  fixes.map((r) => r.trial),
  [3],
);
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|\S/g);
const cwd = mkdtempSync(join(tmpdir(), "tenon-methods-"));
try {
  for (const name of ["inc", "peek"])
    writeFileSync(join(cwd, name), source(name));
  for (const row of trials) {
    assert.equal(row.prompt, replayPrompt(row.revision, prompt));
    const first = check(cli, row.answer);
    const fix = fixes.find((f) => f.trial === row.trial);
    if (fix) {
      assert.equal(first.status, "invalid");
      assert.deepEqual(fix.diagnostic, {
        file: first.file,
        error: first.error,
      });
      assert.equal(fix.question, replayPrompt(fix.revision, repair(row.answer, fix.diagnostic)));
    } else assert.equal(first.status, "ok");
    const answer = JSON.parse((fix ?? row).answer);
    assert.deepEqual(Object.keys(answer).sort(), ["client", "model"]);
    for (const key of ["client", "model"])
      assert.deepEqual(tokens(answer[key]), tokens(source(key)));
    const conflict = check(
      cli,
      JSON.stringify({
        ...answer,
        client: answer.client.replace(
          "inc.advance(edit s, 5)",
          "edit s.advance(5)",
        ),
      }),
    );
    assert.equal(conflict.file, "client");
    assert.equal(conflict.error.code, "ambiguous_method");
    const results = [];
    for (const [provider, delta] of [
      ["points", 5],
      ["points", 29],
      ["id", 5],
    ] as const) {
      const files = {
        model: answer.model.replace("rank = points", "rank = " + provider),
        client: answer.client.replace("edit s, 5", "edit s, " + delta),
        inc: source("inc"),
        peek: source("peek"),
      };
      const ref = run(files, "client.start", 10000, false, "concise");
      assert(ref.ok, JSON.stringify(ref.error));
      const expected = provider === "id" ? 11 : 37 + delta;
      assert.equal(Number(ref.value), expected);
      for (const name of ["model", "client"] as const)
        writeFileSync(join(cwd, name), files[name]);
      execute(["model", "client", "inc", "peek"], "client.start", expected, []);
      results.push({ provider, delta, expected });
    }
    console.log(
      JSON.stringify({
        trial: row.trial,
        first: first.status,
        usage: row.usage,
        retry: fix?.usage,
        results,
        conflict: conflict.error.code,
      }),
    );
  }
  assert.deepEqual(tokens(source("scale")), tokens(scale));
  const reference = checkFiles({ reader, stream, scale });
  assert(reference.invokeBranch);
  writeFileSync(join(cwd, "scale"), source("scale"));
  writeFileSync(join(cwd, "stream"), stream);
  for (const empty of [false, true])
    for (const failed of [false, true]) {
      const r = reference.invokeBranch("reader.inspect", empty, failed);
      writeFileSync(
        join(cwd, "reader"),
        reader +
          "\npub fn start()->U64{return inspect(" +
          empty +
          "," +
          failed +
          ")}",
      );
      execute(
        ["reader", "stream", "scale"],
        "reader.start",
        Number(r.value),
        r.events,
      );
      console.log(
        JSON.stringify({
          empty,
          failed,
          exit: Number(r.value),
          events: r.events,
        }),
      );
    }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

function execute(
  paths: string[],
  entry: string,
  exit: number,
  events: string[],
) {
  const p = Bun.spawnSync(
    [cli, "build", ...paths, "--entry", entry, "-o", "demo", "--trace-cleanup"],
    { cwd },
  );
  assert.equal(p.exitCode, 0, p.stdout.toString());
  const o = Bun.spawnSync([join(cwd, "demo")], {
    cwd,
    env: { PATH: "" },
    timeout: 3000,
  });
  assert.equal(o.exitCode, exit);
  assert.equal(o.stdout.length, 0);
  assert.equal(o.stderr.toString(), events.map((e) => e + "\n").join(""));
}
