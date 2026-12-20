import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { revision } from "../../architecture/program/frontend/tasks";
import { checkFiles } from "../../architecture/program/frontend/check";
import {
  reader,
  stream,
  scale,
} from "../../architecture/program/linking/tasks";
import { prompt, source } from "./trial";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const trials = (await Bun.file(Bun.argv[3] ?? "patterns/raw.jsonl").text())
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .sort((a, b) => a.trial - b.trial);
assert.deepEqual(
  trials.map((r) => r.trial),
  [1, 2, 3],
);
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|=>|==|\S/g);
assert.deepEqual(tokens(source("reader")), tokens(reader));
assert.deepEqual(tokens(source("stream")), tokens(stream));
const ref = checkFiles({ reader, stream, scale });
assert(ref.invokeBranch, JSON.stringify(ref.error));
const cwd = mkdtempSync(join(tmpdir(), "tenon-patterns-"));
const write = (name: string, text: string) =>
  writeFileSync(join(cwd, name), text);
const files = ["reader", "scale", "stream"];
function execute(args: string[], exit: number) {
  const p = Bun.spawnSync([cli, ...args], { cwd });
  assert.equal(p.exitCode, exit, p.stdout.toString() + p.stderr.toString());
  return JSON.parse(p.stdout.toString());
}
function run(text: string, empty: boolean, failed: boolean, offline = false) {
  const expected = ref.invokeBranch!("reader.inspect", empty, failed);
  const exit = offline ? 92 : Number(expected.value);
  write(
    "reader",
    text +
      "\npub fn start()->U64{return inspect(" +
      empty +
      "," +
      failed +
      ")}\n",
  );
  write(
    "stream",
    offline ? stream.replace("Fault.Malformed", "Fault.Offline") : stream,
  );
  execute(
    [
      "build",
      ...files,
      "--entry",
      "reader.start",
      "-o",
      "demo",
      "--trace-cleanup",
    ],
    0,
  );
  const p = Bun.spawnSync([join(cwd, "demo")], {
    cwd,
    env: { PATH: "" },
    timeout: 3000,
  });
  assert.equal(p.exitCode, exit);
  assert.equal(p.stdout.length, 0);
  assert.equal(p.stderr.toString(), expected.events.join("\n") + "\n");
  return { empty, failed, offline, exit, events: expected.events };
}
function scenarios(text: string) {
  return [
    run(text, false, false),
    run(text, true, false),
    run(text, false, true),
    run(text, true, true),
  ];
}
try {
  write("scale", source("scale"));
  console.log(JSON.stringify({ reference: scenarios(reader) }));
  for (const row of trials) {
    assert.deepEqual(row.revision, revision);
    assert(
      row.loaded &&
        row.provider === "x-herald" &&
        row.model === "Small" &&
        row.thinking === "high",
    );
    assert.equal(row.prompt, prompt);
    const answer = JSON.parse(row.answer);
    assert.deepEqual(Object.keys(answer), ["reader"]);
    const text = answer.reader;
    assert.deepEqual(
      tokens(text),
      tokens(
        reader.replace(
          "return 91",
          "match e { Malformed => { return 91 } Offline => { return 92 } }",
        ),
      ),
    );
    const results = [...scenarios(text), run(text, false, true, true)];
    write("stream", stream.replace("Offline", "Offline, Timeout"));
    const growth = execute(["check", ...files], 1);
    assert.equal(growth.file, "reader");
    assert.equal(growth.error.code, "exhaustive");
    assert(growth.error.message.includes("Timeout"));
    write("stream", stream.replace("body: y", "body: x | y"));
    const widened = execute(["check", ...files], 1);
    assert.equal(widened.file, "reader");
    assert.equal(widened.error.code, "conflict");
    console.log(
      JSON.stringify({
        trial: row.trial,
        usage: row.usage,
        results,
        missing: growth.error.message,
        widened: widened.error.code,
      }),
    );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
