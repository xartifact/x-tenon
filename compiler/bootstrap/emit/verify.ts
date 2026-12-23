import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  appendFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { prompt } from "./trial";
import { pack } from "./pack";
import { replayPrompt } from "../../agent/archive";
import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
const dir = mkdtempSync(join(tmpdir(), "emit-"));
const cli = resolve(Bun.argv[2]);
const base = import.meta.dir;
const modules = [
  "lexer",
  "header/header",
  "names/names",
  "tree/tree",
  "expr/expr",
  "exports/exports",
  "blocks/blocks",
  "bindings/bindings",
  "links/links",
  "scalars/scalars",
].map((x) => join(base, "..", x + ".ten"));
const source = readFileSync(join(base, "emit.ten"), "utf8");
const run = (cmd: string[], cwd = dir, clean = false) =>
  Bun.spawnSync(cmd, {
    cwd,
    env: clean ? { PATH: "" } : process.env,
    timeout: 10000,
  });
function build(code: string, entry: string, profile: string) {
  writeFileSync(join(dir, "emit.ten"), code);
  const r = run([
    cli,
    "build",
    ...modules,
    "emit.ten",
    "--entry",
    "emit." + entry,
    "--profile",
    profile,
    "-o",
    entry,
  ]);
  if (r.exitCode !== 0)
    return JSON.parse(r.stdout.toString()).error ?? { exit: r.exitCode };
  return null;
}
function wholeLexer() {
  const lexer = readFileSync(modules[0]);
  writeFileSync(join(dir, "lexer.ten"), lexer);
  assert.equal(
    run([
      cli,
      "build",
      "lexer.ten",
      "--entry",
      "lexer.start",
      "--profile",
      "release",
      "-o",
      "seedLexer",
    ]).exitCode,
    0,
  );
  const corpus: Buffer[] = [
    Buffer.alloc(0),
    Buffer.from("a 界 🌱 42 ->"),
    Buffer.from([0xc0, 0x80]),
    Buffer.from([0, 10, 255]),
    Buffer.from(" ".repeat(1024) + "x".repeat(800) + "\n".repeat(512) + "z"),
    ...modules.map((x) => readFileSync(x)),
    Buffer.from(source),
  ];
  const cases: string[][] = [[], ["absent"], ["."]];
  corpus.forEach((data, i) => {
    writeFileSync(join(dir, "input" + i), data);
    cases.push(["input" + i]);
  });
  const ref = cases.map((args) => run(["./seedLexer", ...args], dir, true));
  assert.deepEqual(
    ref.map((x) => x.exitCode),
    [2, 3, 4, 0, 0, 8, 8, ...Array(corpus.length - 4).fill(0)],
  );
  let generated: Buffer | undefined;
  for (const profile of ["debug", "release"]) {
    assert.equal(build(source, "start", profile), null);
    const clean = join(dir, "lexer-" + profile);
    mkdirSync(clean);
    copyFileSync(join(dir, "start"), join(clean, "gen"));
    writeFileSync(join(clean, "lexer.ten"), lexer);
    const result = run(["./gen", "lexer.ten"], clean, true);
    assert.equal(result.exitCode, 0);
    assert.equal(result.stderr.length, 0);
    if (generated) assert.deepEqual(result.stdout, generated);
    generated = result.stdout;
    writeFileSync(join(dir, "lexer.c"), generated);
    for (const opt of ["-O0", "-O2"]) {
      const built = run([
        "clang",
        "-std=c11",
        opt,
        "lexer.c",
        "-o",
        "newLexer",
      ]);
      assert.equal(built.exitCode, 0, built.stderr.toString());
      for (const [i, args] of cases.entries()) {
        const actual = run(["./newLexer", ...args], dir, true);
        for (const key of ["exitCode", "stdout", "stderr"] as const)
          assert.deepEqual(actual[key], ref[i][key], JSON.stringify(args));
      }
    }
  }
  console.log(
    JSON.stringify({
      lexerCases: cases.length,
      comparisons: cases.length * 4,
      emitTokensBytes: ref.at(-1)!.stdout.length,
    }),
  );
}

function native() {
  const valid: [string, number][] = [
    ["return 0", 0],
    ["var x=1 return x", 1],
    ['var b="a" setByte(edit b,0,255) stdout(b) return byte(b,0)', 255],
    ['var b="a" setByte(edit b,1,3) return 0', 72],
    ['var b="a" setByte(edit b,0,256) return 0', 73],
    ['val b="界@|~" stdout(b) return len(b)', 6],
    ["var x=0 while x<42 {x=x+1} return x", 42],
    [
      "var rem=65535 var digit=48 while 10000<rem+1 {rem=rem-10000 digit=digit+1} return digit",
      54,
    ],
    [
      "var more=true var n=0 while more {if n==5 {more=false} else {n=n+1}} return n",
      5,
    ],
    ["var x=1 while x<6 {var y=x while y<10 {y=y+1} x=x+1} return x", 6],
    ["if true {val a=42 return a} else {val a=0-1 return a}", 42],
    ["if false {return 0-1} return 6", 6],
    ["var i=0 while i<9 {if i!=0 {return i} i=i+1} return 2", 1],
    ["var i=0 while i+1<3 {i=18446744073709551615} return 1", 70],
    ["val b=true if b==false {return 0} else {return 1}", 1],
    ["return 255", 255],
    ["val n=00019 val m=n+n return m+4", 42],
    ["val value=61 // name\n val result=value-13-6 return result", 42],
    ["val x=18446744073709551615 return x-x+7", 7],
    ["return 256", 71],
    ["return 18446744073709551615", 71],
    ["val x=0-1 return 5", 70],
    ["return 18446744073709551615+1-1", 70],
  ];
  const invalid: [string, number][] = [
    ["return missing", 4],
    ["val x=1 x=2 return x", 14],
    ["var x=1 x=true return x", 13],
    ["while 1 {return 1} return 2", 13],
    ["if 1 {return 1} return 0", 13],
    ["if true {val a=1} return a", 4],
    ["if true {return 1}", 15],
    ["if false {return 1} else {return 2} return 3", 17],
    ["val x=0 val x=1 return x", 5],
    ["return true", 13],
    ["return 18446744073709551616", 16],
    ["val n=1", 15],
    ["return 1+", 1],
  ];
  const unit = (body: string) =>
    "module app pub fn start()->U64 {" + body + "}";
  const scalars = readFileSync(modules.at(-1)!, "utf8");
  const fn = scalars.slice(
    scalars.indexOf("fn overlaps("),
    scalars.indexOf("\nfn conflict("),
  );
  assert.ok(fn.startsWith("fn overlaps("));
  const plus = " fn plus(a: U64,b: U64)->U64{return a+b}";
  const functions: [string, number][] = [
    [unit("return plus(1,plus(20,21))") + plus, 42],
    [
      unit(
        "if overlaps(2,4,4){return 0} if overlaps(3,3,0){return 1} if overlaps(2,4,2){return 42} return 3",
      ) + fn,
      42,
    ],
    [
      "module app fn flag(b: Bool)->Bool{return b==false} pub fn start()->U64{if flag(false){return 7}return 0}",
      7,
    ],
    [unit("return plus(0-1,18446744073709551615+1)") + plus, 70],
    [unit("return plus(18446744073709551615,1)") + plus, 70],
    [unit("return wide()-256") + " fn wide()->U64{return 298}", 42],
    [unit("return wide()") + " fn wide()->U64{return 298}", 71],
  ];
  const badCalls: [string, number][] = [
    [unit("return plus(1)") + plus, 10],
    [unit("return plus(1,true)") + plus, 13],
    [unit("return absent(1)"), 7],
  ];
  const lexer = readFileSync(modules[0], "utf8");
  const tokens = lexer.slice(
    lexer.indexOf("pub fn valid("),
    lexer.indexOf("fn lineEnd("),
  );
  const scan =
    unit("val src=arg(0) if valid(src){return tokenEnd(src,0)} return 0") +
    tokens;
  const reads: [string, number, string[]][] = [
    [scan, 5, ["hello()"]],
    [scan, 3, ["界a"]],
    [scan, 2, ["->"]],
    [scan, 6, ['"test"']],
    [
      unit(
        "val src=arg(0) val v=slice(src,1,4) val w=slice(v,1,3) return byte(w,0)+len(w)",
      ),
      69,
      ["ABCD"],
    ],
    [unit("return len(arg(0))"), 4, ["🌱"]],
    [unit("val x=arg(0) return byte(x,1)"), 72, ["x"]],
    [unit("val x=arg(0) val y=slice(x,1,0) return len(y)"), 72, ["x"]],
    [unit("val x=arg(0) val y=slice(x,0,2) return len(y)"), 72, ["x"]],
    [unit("return len(arg(1))"), 2, ["x"]],
  ];
  const tree = readFileSync(modules[3], "utf8");
  const io = tree.slice(
    tree.indexOf("pub fn put("),
    tree.indexOf("fn earlier("),
  );
  const digit = source
    .slice(source.indexOf("fn digit("), source.indexOf("fn symbol("))
    .replaceAll("tree.", "");
  const storage: [string, number][] = [
    [
      unit(
        "var buf=zeros(8) put(edit buf,0,5) val rest=digit(edit buf,65535,10000) stderr(slice(buf,5,6)) return get(buf,0)",
      ) +
        io +
        digit,
      6,
    ],
    [
      unit(
        "var buf=zeros(9) put(edit buf,1,4294967295) stdout(buf) return get(buf,1)-4294967290",
      ) + io,
      5,
    ],
    [unit("val buf=zeros(4294967296) return len(buf)"), 76],
    [unit("val buf=zeros(0) return len(buf)"), 0],
  ];
  const positive: [string, number, string[]?][] = [
    ...valid.map(([b, n]) => [unit(b), n] as [string, number]),
    ...functions,
    ...reads,
    ...storage,
  ];
  const negative = [
    ...invalid.map(([b, n]) => [unit(b), n] as [string, number]),
    ...badCalls,
    [
      unit(
        "var b=zeros(4) val v=slice(b,0,2) put(edit b,0,1) stdout(v) return 0",
      ) + io,
      21,
    ] as [string, number],
    [unit("val b=zeros(4) put(edit b,0,1) return 0") + io, 14] as [
      string,
      number,
    ],
  ];
  const storageOnly = Bun.argv.includes("--storage");
  if (storageOnly) {
    positive.splice(0, positive.length - storage.length);
    negative.splice(0, negative.length - 2);
  }
  const samples: [string, number][] = [
    ...positive.map(([src]) => [src, 0] as [string, number]),
    ...negative,
    [unit("return start()"), 2],
    [
      unit("return a()") + " fn a()->U64{return b()} fn b()->U64{return a()}",
      2,
    ],
    [unit("return 1") + " fn a()->U64{return a()}", 2],
    [unit("return 1") + " fn bad(x: take Bytes)->U64{return 1}", 2],
    [unit('val x="x" release(take x) return 1'), 2],
    [unit("return 1") + " fn extra(x: take Bytes){}", 2],
    ["module app fn start()->U64{return 0}", 2],
    [" ".repeat(65536), 3],
  ];
  if (storageOnly) samples.length = positive.length + negative.length;
  const reference: Buffer[] = [];
  for (const profile of ["debug", "release"]) {
    assert.equal(build(source, "start", profile), null);
    for (const [id, [src, status]] of samples.entries()) {
      for (let pass = 0; pass < 2; pass++) {
        const clean = join(dir, profile + "-" + id + "-" + pass);
        mkdirSync(clean);
        copyFileSync(join(dir, "start"), join(clean, "gen"));
        writeFileSync(join(clean, "input.ten"), src);
        const r = run(["./gen", "input.ten"], clean, true);
        assert.equal(r.exitCode, status, src.slice(0, 100) + r.stderr);
        assert.equal(r.stderr.length, 0);
        if (status) assert.equal(r.stdout.length, 0);
        if (!reference[id]) reference[id] = r.stdout;
        assert.deepEqual(r.stdout, reference[id]);
      }
      if (profile === "release") continue;
      writeFileSync(join(dir, "app.ten"), src);
      if (id >= positive.length) {
        if (id < positive.length + negative.length)
          assert.equal(run([cli, "check", "app.ten"]).exitCode, 1, src);
        continue;
      }
      assert.equal(
        run([cli, "build", "app.ten", "--entry", "app.start", "-o", "seed"])
          .exitCode,
        0,
        src,
      );
      const args = positive[id][2] ?? [];
      const expected = run(["./seed", ...args]);
      assert.equal(expected.exitCode, positive[id][1]);
      if (storageOnly && expected.exitCode !== 76) {
        // Test-only instrumentation counts allocations and normal scope exits.
        const tracked = reference[id].toString().replace(
          "typedef unsigned long long U;",
          `
        static int live;
        static void* counted(size_t n,size_t size){void *p=calloc(n,size); if(p)live++;return p;}
        static void released(void *p){if(p)live--;free(p);}
        __attribute__((destructor)) static void verify(void){if(live)abort();}
        #define calloc counted
        #define free released
        typedef unsigned long long U;`,
        );
        assert.ok(tracked.includes("static int live"));
        writeFileSync(join(dir, "track.c"), tracked);
        assert.equal(
          run(["clang", "-std=c11", "track.c", "-o", "track"]).exitCode,
          0,
        );
        assert.equal(run(["./track"]).exitCode, expected.exitCode);
      }
      writeFileSync(join(dir, "app.c"), reference[id]);
      for (const opt of ["-O0", "-O2"]) {
        const c = run(["clang", "-std=c11", opt, "app.c", "-o", "new"]);
        assert.equal(c.exitCode, 0, c.stderr.toString());
        const actual = run(["./new", ...args], dir, true);
        for (const key of ["exitCode", "stdout", "stderr"] as const)
          assert.deepEqual(actual[key], expected[key], src);
      }
    }
  }
  console.log(
    JSON.stringify({
      programs: positive.length,
      invalid: negative.length,
      otherRejections: samples.length - positive.length - negative.length,
      isolatedRuns: samples.length * 4,
      nativeComparisons: positive.length * 2,
    }),
  );
}
function rows(file: string) {
  return readFileSync(join(base, file), "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
}
async function small() {
  let probe = "pub fn probe()->U64 {var buf=zeros(8)\n";
  let n = 0;
  for (const place of [1, 10, 100, 1000, 10000]) {
    for (let q = 0; q < 10; q++) {
      const input = q * place + place - 1;
      if (input > 65535) continue;
      n++;
      probe +=
        "tree.put(edit buf,0,5) setByte(edit buf,5,0)\nif digit(edit buf," +
        input +
        "," +
        place +
        ") != " +
        (place - 1) +
        " {return " +
        n +
        "}\nif tree.get(buf,0) != 6 {return " +
        n +
        "}\nif byte(buf,5) != " +
        (48 + q) +
        " {return " +
        n +
        "}\n";
    }
  }
  probe += "return 0}";
  const stages = Bun.argv.indexOf("--generations");
  function compareStages(code: string, expected: number, invalid: boolean) {
    if (stages < 0) return;
    const input =
      code.replace("pub fn start()", "pub fn driver()") +
      "\n" +
      probe.replace("fn probe()", "fn start()");
    writeFileSync(
      join(dir, "agent.pack"),
      pack([...modules.map((x) => readFileSync(x)), Buffer.from(input)]),
    );
    let previous: Buffer | undefined;
    for (const stage of ["second", "third"]) {
      const compiler = resolve(Bun.argv[stages + 1], stage, "tenon");
      const emitted = run([compiler, "agent.pack", "emit"], dir, true);
      assert.equal(emitted.exitCode, invalid ? 14 : 0);
      assert.equal(emitted.stderr.length, 0);
      if (invalid) {
        assert.equal(emitted.stdout.length, 0);
        continue;
      }
      if (previous) assert.deepEqual(emitted.stdout, previous);
      previous = emitted.stdout;
      writeFileSync(join(dir, "agent.c"), previous);
      const build = run(
        ["/usr/bin/clang", "-O1", "-std=c11", "agent.c", "-o", "agent"],
        dir,
        true,
      );
      assert.equal(build.exitCode, 0, build.stderr.toString());
      const result = run(["./agent"], dir, true);
      assert.equal(result.exitCode, expected);
      assert.equal(result.stderr.length, 0);
    }
  }
  const grade = (code: string) => {
    const err = build(code + "\n" + probe, "probe", "release");
    if (err) {
      assert.equal(err.code, "immutable");
      compareStages(code, 14, true);
      return err;
    }
    const r = run(["./probe"], dir, true);
    compareStages(code, r.exitCode, false);
    return r.exitCode === 0
      ? null
      : {
          failedProbe: r.exitCode,
          stderr: r.stderr.toString(),
          expected: "cursor 6 and ASCII quotient at byte 5; remainder returned",
        };
  };
  assert.equal(grade(source), null);
  const begin = source.indexOf("{", source.indexOf("fn digit(")) + 1;
  const end = source.indexOf("\n}", begin);
  function check(row: any, p: string) {
    assert.deepEqual(
      [row.provider, row.model, row.thinking, row.loaded, row.prompt],
      ["x-herald", "Small", "high", true, replayPrompt(row.revision, p)],
    );
    let body;
    try {
      body = JSON.parse(row.answer).body;
    } catch {
      return { format: "JSON" };
    }
    return grade(source.slice(0, begin) + "\n" + body + source.slice(end));
  }
  const raw = rows("raw.jsonl");
  assert.deepEqual(
    raw.map((r) => r.trial),
    [1, 2, 3],
  );
  const path = join(base, "repairs.jsonl");
  const fixes = existsSync(path) ? rows("repairs.jsonl") : [];
  let i = 0;
  for (const r of raw) {
    const failure = check(r, prompt);
    const info = { trial: r.trial, probes: n };
    console.log(JSON.stringify({ ...info, round: 1, failure }));
    if (!failure) continue;
    const question =
      prompt +
      "\nYour answer:\n" +
      r.answer +
      "\nFirst native failure:\n" +
      JSON.stringify(failure) +
      "\nRepair your answer. Return ONLY the requested JSON.";
    if (!fixes[i] && Bun.argv.includes("--repair")) {
      const fix = {
        trial: r.trial,
        revision,
        prompt: question,
        ...(await ask(question, skillPath)),
      };
      appendFileSync(path, JSON.stringify(fix) + "\n");
      fixes.push(fix);
    }
    const fix = fixes[i++];
    assert.equal(fix.trial, r.trial);
    console.log(
      JSON.stringify({ ...info, round: 2, failure: check(fix, question) }),
    );
  }
  assert.equal(i, fixes.length);
}
try {
  if (!Bun.argv.includes("--small")) {
    if (!Bun.argv.includes("--storage")) wholeLexer();
    if (!Bun.argv.includes("--lexer")) native();
  }
  if (!Bun.argv.includes("--native") && !Bun.argv.includes("--lexer"))
    await small();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
