import { prompt as linkPrompt } from "../links/trial";
import { bundle } from "../links/pack";
import { prompt as bindingPrompt } from "../bindings/trial";
import { prompt as blockPrompt } from "./trial";
import { replayPrompt } from "../../agent/archive";
import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  existsSync,
} from "node:fs";

const links = Bun.argv.includes("--links");
const bindings = Bun.argv.includes("--bindings");
const root = links
  ? join(import.meta.dir, "../links")
  : bindings
    ? join(import.meta.dir, "../bindings")
    : import.meta.dir;
const prompt = links ? linkPrompt : bindings ? bindingPrompt : blockPrompt;
const unit = links ? "links" : bindings ? "bindings" : "blocks";
const allowed = links
  ? ["header.matches", "tree.get"]
  : bindings
    ? ["header.wordEnd", "header.matches", "tree.get", "slice"]
    : [
        "header.next",
        "header.matches",
        "header.identifier",
        "expr.append",
        "tree.put",
        "tree.get",
        "expr.rejected",
        "mark",
      ];
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const live = Bun.argv.includes("--repair");
const read = (name: string) => readFileSync(join(root, name), "utf8");
const rows = (name: string) =>
  read(name)
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
const original = read(unit + ".ten");
const begin =
  original.indexOf(
    "{",
    original.indexOf(
      links ? "fn find(" : bindings ? "fn lookup(" : "fn store(",
    ),
  ) + 1;
const end = original.indexOf("\n}", begin);
const valid = [
  "setByte(edit a,0,1)",
  "setByte(edit dst,n+1,byte(src,k+2))",
  "setByte // }🌲\n ( edit a , f(1,2), g(x+y,b))",
  "setByte(edit x,len(a)-1,v) setByte(edit y,2,k)",
];
const blockCases = [
  ...valid,
  "setByte edit a,1,2)",
  "setByte(a,1,2)",
  "setByte(read a,1,2)",
  "setByte(edit 0,1,2)",
  "setByte(edit a 1,2)",
  "setByte(edit a,1 2)",
  "setByte(edit a,1+,2)",
  "setByte(edit a,,2)",
  "setByte(edit a,1,)",
  "setByte(edit a,1,b+1)",
  "setByte(edit a,1,b",
  "setByte(edit a,1,f(1+))",
].map((stmt) => ({
  source:
    "module m fn run(){while true {if x {" +
    stmt +
    "} else {f()} } return 2} fn next(){return f(2+1)}",
}));
const bindingCases = [
  [0, "fn f(){}"],
  [0, "fn f(x: U64){if true {while false {val xx=x}}}"],
  [0, "fn f(a: U64,aa: U64){val aaa=a+aa if true {val x=aaa} else {val x=aa}}"],
  [0, "fn f(){var i=0 while i<1 {i=i+1} val x=i}"],
  [0, "fn f(data: edit Bytes){val i=1 setByte(edit data,i,byte(data,i))}"],
  [0, "fn f(){val a=1 if true {val b=a} val b=a} fn g(){val a=2 val b=a}"],
  [0, "fn f(x: U64){val xyz=1 // 🌲\n val y=x+xyz}"],
  [4, "fn f(){val x=x}"],
  [4, "fn f(){val x=y val y=1}"],
  [4, "fn f(){if true {val n=1} else {val x=n}}"],
  [4, "fn f(){while false {val n=2} val x=n}"],
  [4, "fn f(){val n=1} fn g(){val x=n}"],
  [4, "fn f(ab: U64){val n=a}"],
  [4, "fn f(a: U64){val n=ab}"],
  [5, "fn f(x: U64){val x=2}"],
  [5, "fn f(x: U64,x: U64){}"],
  [5, "fn f(){val x=2 if true {val x=3}}"],
  [5, "fn f(){val x=2 var x=y}"],
] as const;
const lib = "module lib pub fn f(){} fn hidden(){} pub fn far(a: U64){}";
const other = "module other pub fn f(){} pub fn hidden(){}";
const main =
  "module main import lib import other fn run(){other.f() f() lib.f()} fn f(){}";
const linkCases: [number, ...string[]][] = [
  [0, main, lib, other],
  [0, other, lib, main],
  [0, lib, main, other],
  [0, "module m fn f(){next()} fn next(){}"],
  [0, "module m fn len(){} fn g(){len()}"],
  [0, "module m fn g(){val n=len(arg(0))}"],
  [0, "module m import lib fn run(){lib . far(1)}", lib],
  [0, "module m"],
  [5, "module m fn f(){} fn f(){}"],
  [9, other, lib, "module m import lib fn f(){lib.hidden()}"],
  [7, lib, "module m import lib fn g(){f()}"],
  [6, lib, "module m fn f(){lib.f()}"],
  [7, lib, "module m import lib fn f(){lib.fa()}"],
  [7, lib, "module m import lib fn f(){lib.farther()}"],
  [10, lib, "module m import lib fn f(){lib.far()}"],
  [11, lib, "module m import lib fn f(lib: U64){lib.f()}"],
  [7, "module m fn f(){missing()}"],
  [
    0,
    "module m fn run(){last()} " +
      Array.from({ length: 50 }, (_, i) => "fn item" + i + "(){}").join(" ") +
      " fn last(){}",
  ],
];
const cases = links
  ? linkCases.map(([, ...sources]) => ({ source: sources.join("\n") }))
  : bindings
    ? bindingCases.map(([, body]) => ({ source: "module m " + body }))
    : blockCases;
const dir = mkdtempSync(join(tmpdir(), "tenon-tree-"));
function build(code: string, out: string) {
  writeFileSync(join(dir, unit + ".ten"), code);
  const r = Bun.spawnSync(
    [
      cli,
      "build",
      "lexer.ten",
      "header.ten",
      "names.ten",
      "tree.ten",
      "expr.ten",
      "exports.ten",
      "blocks.ten",
      ...(links || bindings ? ["bindings.ten"] : []),
      ...(links ? ["links.ten"] : []),
      "--entry",
      unit + ".start",
      "-o",
      out,
      "--profile",
      "release",
    ],
    { cwd: dir, timeout: 20000 },
  );
  if (r.exitCode === 0) return null;
  assert.ok(r.exitCode === 1 || r.exitCode === 2, r.stdout.toString());
  return JSON.parse(r.stdout.toString()).error;
}
function run(exe: string, i: number) {
  const path = join(dir, String(i));
  const r = Bun.spawnSync([join(dir, exe), path], {
    timeout: 2000,
  });
  return {
    code: r.exitCode,
    error: r.stderr.toString(),
    bytes: r.stdout.toString("hex"),
  };
}
try {
  if (links)
    writeFileSync(
      join(dir, "bindings.ten"),
      read("../bindings/bindings.ten"),
    );
  if (bindings || links)
    writeFileSync(join(dir, "blocks.ten"), read("../blocks/blocks.ten"));
  for (const n of ["tree", "expr", "exports"])
    writeFileSync(
      join(dir, n + ".ten"),
      read("../" + n + "/" + n + ".ten"),
    );
  writeFileSync(join(dir, "names.ten"), read("../names/names.ten"));
  writeFileSync(join(dir, "header.ten"), read("../header/header.ten"));
  writeFileSync(join(dir, "lexer.ten"), read("../lexer.ten"));
  assert.equal(build(original, "reference"), null);
  const expected = cases.map(({ source }, i) => {
    writeFileSync(
      join(dir, String(i)),
      links
        ? bundle(source.split("\n").map((s) => Buffer.from(s))).bytes
        : source,
    );
    const r = run("reference", i);
    assert.equal(
      r.code,
      links
        ? linkCases[i][0]
        : bindings
          ? bindingCases[i][0]
          : i < valid.length
            ? 0
            : 1,
    );
    return r;
  });
  function grade(row: any, question: string) {
    assert.deepEqual(
      [row.provider, row.model, row.thinking, row.loaded, row.prompt],
      ["x-herald", "Small", "high", true, replayPrompt(row.revision, question)],
    );
    let body;
    try {
      body = JSON.parse(row.answer).body;
    } catch {
      return { format: "expected JSON" };
    }
    const code =
      (bindings || links) && typeof body === "string"
        ? body
        : typeof body === "string"
          ? body.replace(/"(?:edit|[(),])"/g, "")
          : "";
    if (
      typeof body !== "string" ||
      /["/]|\bfn\b/.test(code) ||
      [...code.matchAll(/([\w.]+)\s*\(/g)].some(
        ([, name]) => !allowed.includes(name),
      )
    )
      return { format: "only the requested body and helpers" };
    const error = build(
      original.slice(0, begin) + "\n" + body + original.slice(end),
      "candidate",
    );
    if (error)
      return {
        error,
        bodyLine: error.line - original.slice(0, begin).split("\n").length,
      };
    for (let i = 0; i < cases.length; i++) {
      const actual = run("candidate", i);
      if (!isDeepStrictEqual(expected[i], actual))
        return {
          case: i + 1,
          source: cases[i].source.slice(0, 300),
          expected: expected[i].bytes.slice(0, 120),
          actual: actual.bytes.slice(0, 120),
          expectedCode: expected[i].code,
          code: actual.code,
          error: actual.error,
        };
    }
    return null;
  }
  const raw = rows("raw.jsonl");
  assert.deepEqual(
    raw.map((r) => r.trial),
    [1, 2, 3],
  );
  // Offline controls never alter the raw answer or the diagnostic sent to pi.
  const reverse = Bun.argv.includes("--reverse-zero");
  if (reverse || Bun.argv.includes("--newlines")) {
    assert.equal(reverse, bindings);
    assert.ok(!live);
    for (const row of raw) {
      const answer = JSON.parse(row.answer);
      if (reverse) {
        // Only this pure comparison, never reorder calls with side effects.
        const swapped = answer.body.replace(
          /^while ([a-z][a-zA-Z0-9]*) > 0 \{$/m,
          "while 0 < $1 {",
        );
        if (swapped === answer.body) continue;
        answer.body = swapped;
      } else {
        if (!answer.body.includes("\\n") || answer.body.includes("\n"))
          continue;
        answer.body = answer.body.replaceAll("\\n", "\n");
      }
      console.log(
        JSON.stringify({
          trial: row.trial,
          suiteSize: cases.length,
          failure: grade({ ...row, answer: JSON.stringify(answer) }, prompt),
        }),
      );
    }
  } else {
    const variant = Bun.argv.includes("--comparison-full")
      ? "full"
      : Bun.argv.includes("--comparison-hints")
        ? "hints"
        : null;
    if (variant) assert.ok(links || bindings);
    const archive = variant
      ? "../comparison/" + unit + "-" + variant + "-repairs.jsonl"
      : "repairs.jsonl";
    const path = join(root, archive);
    const fixes = existsSync(path) ? rows(archive) : [];
    let index = 0;
    for (const r of raw) {
      const failure = grade(r, prompt);
      console.log(
        JSON.stringify({
          trial: r.trial,
          round: 1,
          suiteSize: cases.length,
          failure,
        }),
      );
      if (!failure) continue;
      const question =
        prompt +
        "\nYour answer:\n" +
        r.answer +
        "\nFirst native failure:\n" +
        JSON.stringify(failure) +
        "\nRepair your answer. Return ONLY the requested JSON.";
      if (live && !fixes[index]) {
        const fix = {
          trial: r.trial,
          revision,
          prompt: question,
          ...(await ask(question, skillPath)),
        };
        appendFileSync(path, JSON.stringify(fix) + "\n");
        fixes.push(fix);
      }
      const fix = fixes[index++];
      assert.equal(fix.trial, r.trial);
      if (
        links &&
        !live &&
        Bun.argv.includes("--index-start") &&
        fix.trial === 1
      ) {
        const answer = JSON.parse(fix.answer);
        assert.ok(answer.body.startsWith("var p = 0\n"));
        answer.body = answer.body.replace(/^var p = 0/, "var p = 1");
        console.log(
          JSON.stringify({
            trial: fix.trial,
            control: "index-start",
            suiteSize: cases.length,
            failure: grade(
              { ...fix, answer: JSON.stringify(answer) },
              question,
            ),
          }),
        );
      }
      console.log(
        JSON.stringify({
          trial: r.trial,
          round: 2,
          suiteSize: cases.length,
          failure: grade(fix, question),
        }),
      );
    }
    assert.equal(index, fixes.length);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
