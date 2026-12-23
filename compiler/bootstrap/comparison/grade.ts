import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { replayPrompt } from "../../agent/archive";
import { prompt } from "./trial";

const raw = readFileSync(join(import.meta.dir, "raw.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
assert.deepEqual(
  raw.map((r) => [r.trial, r.full]),
  [
    [1, false],
    [1, true],
    [2, true],
    [2, false],
    [3, false],
    [3, true],
  ],
);
const masks = [[], [0, 6, 11], [1, 4, 8, 12]];
const offset = "abcdefghijklm";
const value = offset.toUpperCase();
function fixture(body: string, hits: number[]) {
  return `module probe
fn latest(lo: U64, hi: U64, budget: U64) -> U64 {
${body}
}
fn eligible(n: U64) -> Bool {
    val trace = "${offset}"
    stdout(slice(trace,n,n+1))
    ${hits.map((n) => "if n == " + n + " { return true }").join("\n")}
    return false
}
fn report(n: U64) {
    if n == 255 { val miss = "." stdout(miss) }
    else { val names = "${value}" stdout(slice(names,n,n+1)) }
}
pub fn start() -> U64 {
    var lo = 0
    while lo < 13 {
        var hi = 0
        while hi < 13 {
            var budget = 0
            while budget < 13 {
                report(latest(lo,hi,budget))
                budget = budget + 1
            }
            hi = hi + 1
        }
        lo = lo + 1
    }
    return 0
}`;
}
function oracle(hits: number[]) {
  let out = "";
  for (let lo = 0; lo <= 12; lo++)
    for (let hi = 0; hi <= 12; hi++)
      for (let budget = 0; budget <= 12; budget++) {
        let result = ".";
        for (let i = Math.min(hi, budget); i >= lo; i--) {
          out += offset[i];
          if (hits.includes(i)) {
            result = value[i];
            break;
          }
        }
        out += result;
      }
  return out;
}
const dir = mkdtempSync(join(tmpdir(), "tenon-probe-"));
function grade(variant: string, body: string) {
  const cli = resolve(Bun.argv[2], variant);
  const code = body.replace(/\/\/[^\n]*/g, "");
  if (
    /["/]|\bfn\b/.test(code) ||
    [...code.matchAll(/([\w.]+)\s*\(/g)].some(([, f]) => f !== "eligible")
  )
    return { format: true };
  for (const hits of masks) {
    writeFileSync(join(dir, "probe.ten"), fixture(body, hits));
    const r = Bun.spawnSync(
      [
        cli,
        "build",
        "probe.ten",
        "--entry",
        "probe.start",
        "--profile",
        "release",
        "-o",
        "program",
      ],
      { cwd: dir, timeout: 20000 },
    );
    if (r.exitCode !== 0) {
      assert.ok([1, 2].includes(r.exitCode), r.stderr.toString());
      return JSON.parse(r.stdout.toString()).error;
    }
    const result = Bun.spawnSync([join(dir, "program")], {
      cwd: dir,
      timeout: 3000,
      maxBuffer: 100000,
    });
    if (
      result.exitCode !== 0 ||
      result.stderr.length ||
      result.stdout.toString() !== oracle(hits)
    )
      return { hits, exit: result.exitCode, traceMismatch: true };
  }
  return null;
}
try {
  for (const variant of ["base", "hints", "full"]) {
    assert.equal(
      grade(
        variant,
        "var k=hi while lo < k + 1 { if k < budget + 1 { if eligible(k) { return k } } if k == 0 { return 255 } k=k-1 } return 255",
      ),
      null,
    );
    for (const r of raw) {
      assert.deepEqual(
        [r.provider, r.model, r.thinking, r.loaded, r.prompt],
        [
          "x-herald",
          "Small",
          "high",
          true,
          replayPrompt(r.revision, prompt(r.full)),
        ],
      );
      let body;
      try {
        body = JSON.parse(r.answer).body;
      } catch {}
      const failure =
        typeof body === "string" ? grade(variant, body) : { format: true };
      console.log(
        JSON.stringify({
          variant,
          fullPrompt: r.full,
          trial: r.trial,
          bytes: typeof body === "string" ? Buffer.byteLength(body) : null,
          failure,
        }),
      );
    }
  }
} finally {
  rmSync(dir, { force: true, recursive: true });
}
