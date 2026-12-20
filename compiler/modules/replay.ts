import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { revision } from "../../architecture/program/frontend/tasks";
import { checkFiles } from "../../architecture/program/frontend/check";
import { bad } from "../../architecture/program/optional/types";
import { prompt, source } from "./trial";

const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const rows = (await Bun.file(Bun.argv[3] ?? "modules/raw.jsonl").text())
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .sort((a, b) => a.trial - b.trial);
assert.deepEqual(
  rows.map((r) => r.trial),
  [1, 2, 3],
);
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|==|\?:|\S/g);
const merged = await Bun.file("result/demo.tenon").text();
const cwd = mkdtempSync(join(tmpdir(), "tenon-modules-"));
try {
  writeFileSync(join(cwd, "a"), source("faults"));
  for (const row of rows) {
    assert.deepEqual(row.revision, revision);
    assert.equal(row.prompt, prompt);
    assert(
      row.loaded &&
        row.provider === "x-herald" &&
        row.model === "Small" &&
        row.thinking === "high",
    );
    const answer = JSON.parse(row.answer);
    assert.deepEqual(Object.keys(answer).sort(), ["packet", "reader"]);
    for (const name of ["packet", "reader"])
      assert.deepEqual(tokens(answer[name]), tokens(source(name)));
    writeFileSync(join(cwd, "b"), answer.reader);
    const results = ["ABC", "ZBC", "@BC"].map((text) => {
      // The reference byte evaluator supports this program in its merged form.
      const ref = checkFiles({ packet: merged.replace("ABC", text) });
      assert(ref.invoke);
      const { value, stats } = ref.invoke("packet.start", []);
      const exit = text === "ABC" ? 66 : text === "ZBC" ? 75 : 74;
      assert.equal(value, exit === 74 ? bad : BigInt(exit));
      assert.equal(stats.failure, exit === 74 ? "packet.Issue.Bad" : undefined);
      assert.equal(stats.fallbacks, Number(exit === 75));
      writeFileSync(join(cwd, "c"), answer.packet.replace("ABC", text));
      const build = Bun.spawnSync(
        [
          cli,
          "build",
          "b",
          "c",
          "a",
          "--entry",
          "reader.start",
          "-o",
          "demo",
          "--trace-cleanup",
        ],
        { cwd },
      );
      assert.equal(build.exitCode, 0, build.stdout.toString());
      const run = Bun.spawnSync([join(cwd, "demo")], {
        cwd,
        env: { PATH: "" },
        timeout: 3000,
      });
      assert.equal(run.exitCode, exit);
      assert.equal(run.stdout.length, 0);
      const failure = exit === 74 ? "tenon: err faults.Issue.Bad\n" : "";
      assert.equal(
        run.stderr.toString(),
        stats.events.join("\n") + "\n" + failure,
      );
      return { text, exit, events: stats.events, failure };
    });
    console.log(
      JSON.stringify({ trial: row.trial, results, usage: row.usage }),
    );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
