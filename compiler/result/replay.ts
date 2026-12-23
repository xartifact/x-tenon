import { replayPrompt } from "../agent/archive";
import { checkFiles } from "../../architecture/program/frontend/check";
import { bad } from "../../architecture/program/optional/types";
import { prompt } from "./trial";
import { rows, repair } from "./repair";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const input = rows(Bun.argv[3] ?? "result/small.jsonl").sort((a, b) => a.trial - b.trial);
const fixes = rows(Bun.argv[4] ?? "result/repairs.jsonl");
const canonical = readFileSync("result/demo.ten", "utf8");
const tokens = (s: string) => s.match(/"[^"]*"|\w+|->|==|\?:|\S/g);
const cwd = mkdtempSync(join(tmpdir(), "tenon-result-"));
const file = join(cwd, "packet.ten"),
  binary = join(cwd, "demo");
const cmd = [cli, "build", "packet.ten", "--entry", "packet.start", "-o", "demo"];
function validate(r: any) {
  replayPrompt(r.revision);
  assert(r.loaded && r.provider === "x-herald" && r.model === "Small" && r.thinking === "high");
  return JSON.parse(r.answer).source;
}
function execute(source: string, text: string, trace: boolean) {
  const program = source.replace('"ABC"', JSON.stringify(text));
  const ref = checkFiles({ packet: program });
  assert(ref.invoke, JSON.stringify(ref.error));
  const result = ref.invoke("packet.start", []);
  const failure = text[0] === "@",
    absent = text[0] === "Z";
  const exit = failure ? 74 : absent ? 75 : text.charCodeAt(1);
  const events = failure
    ? ["drop input", "drop backup", "drop header"]
    : ["drop input", "take header", "take backup"];
  assert.equal(result.value, failure ? bad : BigInt(exit));
  assert.equal(result.stats.failure, failure ? "packet.Issue.Bad" : undefined);
  assert.deepEqual(result.stats.events, events);
  assert.equal(result.stats.fallbacks, Number(absent));
  assert.equal(result.stats.calls, 2);
  writeFileSync(file, program);
  rmSync(binary, { force: true });
  const compiled = Bun.spawnSync(trace ? [...cmd, "--trace-cleanup"] : cmd, { cwd });
  assert.equal(compiled.exitCode, 0, compiled.stdout.toString());
  const p = Bun.spawnSync([binary], { cwd, env: { PATH: "" }, timeout: 3000 });
  assert.equal(p.exitCode, exit);
  assert.equal(p.stdout.length, 0);
  assert.equal(
    p.stderr.toString(),
    (trace ? events.join("\n") + "\n" : "") + (failure ? "tenon: err packet.Issue.Bad\n" : ""),
  );
  return { text, exit, trace, fallbacks: result.stats.fallbacks, events: trace ? events : [] };
}
try {
  assert.deepEqual(
    input.map((r) => r.trial),
    [1, 2, 3],
  );
  assert.equal(fixes.length, 6);
  for (const row of input) {
    const original = validate(row);
    assert.equal(row.prompt, replayPrompt(row.revision, prompt));
    rmSync(binary, { force: true });
    writeFileSync(file, original);
    const first = Bun.spawnSync(cmd, { cwd, env: { PATH: "" } });
    assert.equal(first.exitCode, 1);
    assert(!existsSync(binary));
    const diag = JSON.parse(first.stdout.toString()).error;
    assert.equal(diag.code, "type");
    assert.equal(diag.line, 8);
    console.log(JSON.stringify({ trial: row.trial, first: false, diag, usage: row.usage }));
    for (const variant of ["original", "updated"]) {
      const fix = fixes.find((r) => r.trial === row.trial && r.variant === variant);
      const source = validate(fix);
      assert.deepEqual(
        fix.error,
        variant === "updated" ? diag : { ...diag, message: "expected Optional, found U64" },
      );
      assert.equal(fix.question, replayPrompt(fix.revision, repair(row.answer, fix.error)));
      assert.deepEqual(tokens(source), tokens(canonical));
      const outputs = ["ABC", "ACC", "ZBC", "@BC"].map((t) => execute(source, t, true));
      console.log(
        JSON.stringify({ trial: row.trial, variant, passed: true, outputs, usage: fix.usage }),
      );
    }
  }
  console.log(
    JSON.stringify({ normal: ["ABC", "ZBC", "@BC"].map((t) => execute(canonical, t, false)) }),
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
