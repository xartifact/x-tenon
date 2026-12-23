import { ask } from "../../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../../architecture/program/conformance/tasks";
import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  rmSync,
  mkdtempSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const cli = resolve(Bun.argv[2]);
const live = Bun.argv.includes("--live");
const probe = Bun.argv.includes("--probe");
const raw = join(import.meta.dir, "raw.jsonl");
const read = (f: string) => readFileSync(f, "utf8");
const names =
  "lexer header names tree expr exports blocks bindings links scalars emit".split(
    " ",
  );
const files = names.map((x) => x + ".tenon");
const clean = names.map((x) =>
  read("bootstrap/" + (x === "lexer" ? "" : x + "/") + x + ".ten"),
);
const tasks: [string, string, string][] = [
  ["lexer", "var count = 1", "var count = true"],
  ["header", "lexer.tokenEnd(list, i)", "lexer.tokenEnd(list)"],
  ["tree", "var n = value", "val n = value"],
  [
    "expr",
    "tree.put(edit out, cursor + 2, start)",
    "tree.put(out, cursor + 2, start)",
  ],
  ["exports", "header.next(src, name)", "header.step(src, name)"],
  [
    "bindings",
    "val name = tree.get(table, i)",
    "val name = tree.get(table, index)",
  ],
];
const rows = existsSync(raw)
  ? read(raw)
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x))
  : [];
const grammar = read(join(root, "grammar.ebnf"));
const hash = (x: string) =>
  new Bun.CryptoHasher("sha256").update(x).digest("hex");
const dir = mkdtempSync(join(tmpdir(), "blind-"));
let incremental = false;
const run = (mode: string, ...args: string[]) =>
  Bun.spawnSync([cli, mode, ...files, "--entry", "emit.start", ...args], {
    cwd: dir,
    env: incremental
      ? { PATH: "", TENON_INCREMENTAL: "1", TENON_CACHE: dir }
      : { PATH: "" },
    timeout: 10000,
  });
const write = (texts: string[]) =>
  texts.forEach((x, i) => writeFileSync(join(dir, files[i]), x));
const emission = () => {
  const r = run("emit", "-o", "compiler.c");
  return r.exitCode === 0 ? hash(read(join(dir, "compiler.c"))) : null;
};
const jobs: any[] = [];
try {
  write(clean);
  const baseline = emission();
  assert.ok(baseline);
  incremental = true;
  assert.equal(emission(), baseline);
  incremental = false;
  for (let t = 0; t < tasks.length; t++) {
    const [file, old, bad] = tasks[t];
    const source = clean.slice();
    const index = names.indexOf(file);
    source[index] = source[index].replace(old, bad);
    write(source);
    const plain = run("check");
    const structured = run("check", "--format", "agent");
    assert.ok(plain.exitCode);
    assert.equal(plain.exitCode, structured.exitCode);
    incremental = true;
    const cached = run("check", "--format", "agent");
    incremental = false;
    assert.equal(cached.exitCode, plain.exitCode);
    assert.equal(cached.stdout.toString(), structured.stdout.toString());
    const report = JSON.parse(structured.stdout.toString());
    const loc = report.report.error.primary;
    console.error(file, plain.exitCode, loc?.file, loc?.line);
    assert.equal(loc?.file, files[index]);
    const stale = run("check", "--expect-snapshot", report.snapshot);
    assert.equal(stale.exitCode, plain.exitCode);
    // Snapshot is consumed by the host; no opaque build-specific identifier in model context.
    delete report.snapshot;
    const context = tasks
      .map(([name]) => {
        const i = names.indexOf(name);
        return (
          files[i] +
          "\n" +
          source[i]
            .split("\n")
            .slice(0, 24)
            .map((s, k) => k + 1 + " " + s)
            .join("\n")
        );
      })
      .join("\n");
    for (let round = 1; round <= 3; round++)
      for (const mode of (t + round) % 2
        ? ["text", "agent"]
        : ["agent", "text"]) {
        const diagnostic =
          mode === "text"
            ? plain.stderr.toString().trim()
            : JSON.stringify(report);
        const prompt = [
          spec,
          grammar,
          "One line in these six excerpts from the self-hosting Tenon compiler regressed. Find the file and line and restore the original behavior with the smallest edit to that line. The excerpts end at line 24, so ignore truncation. The external header API provides next, matches, wordEnd and contains. No tools. Return only a raw JSON object with keys file (include .tenon), line (1-based integer), replacement (complete line, preserve indentation, omit number).",
          context,
          diagnostic,
        ].join("\n");
        jobs.push({ t, round, mode, prompt, diagnostic, source });
      }
  }
  if (!probe) {
    if (live) {
      // Each independent pi request runs in an isolated session. Counterbalance within each task.
      const queue = jobs.filter(
        (j) =>
          !rows.some(
            (r) => r.t === j.t && r.round === j.round && r.mode === j.mode,
          ),
      );
      async function sample() {
        while (queue.length) {
          const { t, round, mode, prompt, diagnostic } = queue.shift();
          const start = performance.now();
          console.error("sampling", t, round, mode);
          const answer = await ask(prompt, skillPath, 180_000);
          const record = {
            t,
            round,
            mode,
            revision,
            hash: hash(prompt),
            diagnostic,
            ms: Math.round(performance.now() - start),
            ...answer,
          };
          appendFileSync(raw, JSON.stringify(record) + "\n");
          rows.push(record);
          console.error("collected", rows.length);
        }
      }
      await Promise.all([sample(), sample(), sample()]);
    }
    assert.equal(rows.length, jobs.length);
    for (const { t, round, mode, prompt, diagnostic, source } of jobs) {
      const r = rows.find(
        (x) => x.t === t && x.round === round && x.mode === mode,
      );
      assert.deepEqual(r.revision, revision);
      assert.equal(r.hash, hash(prompt));
      assert.equal(r.diagnostic, diagnostic);
      assert.deepEqual(
        [r.provider, r.model, r.thinking, r.loaded],
        ["x-herald", "Small", "high", true],
      );
      const fence = r.answer
        .trim()
        .match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/);
      let result = "format";
      let indentOnly = false;
      try {
        const { file, line, replacement } = JSON.parse(fence?.[1] ?? r.answer);
        const i = files.indexOf(file);
        if (
          i >= 0 &&
          Number.isInteger(line) &&
          line >= 1 &&
          line <= 24 &&
          typeof replacement === "string" &&
          !/[\r\n]/.test(replacement)
        ) {
          const texts = source.slice(),
            lines = texts[i].split("\n");
          const indent = lines[line - 1].match(/^\s*/)?.[0] ?? "";
          lines[line - 1] = replacement;
          texts[i] = lines.join("\n");
          write(texts);
          const actual = emission();
          incremental = true;
          assert.equal(emission(), actual);
          incremental = false;
          if (
            actual !== baseline &&
            actual !== null &&
            replacement !== indent + replacement.trimStart()
          ) {
            lines[line - 1] = indent + replacement.trimStart();
            texts[i] = lines.join("\n");
            write(texts);
            indentOnly = emission() === baseline;
          }
          result =
            actual === baseline
              ? "identical"
              : actual === null
                ? "rejected"
                : "different";
        }
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
      }
      console.log(
        JSON.stringify({
          t,
          round,
          mode,
          result: fence ? "format" : result,
          unfenced: result,
          indentOnly,
          ms: r.ms,
          input: r.usage.input,
          output: r.usage.output,
        }),
      );
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
