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
const dir = mkdtempSync(join(tmpdir(), "repair-"));
const cli = resolve(Bun.argv[2]);
const raw = join(import.meta.dir, "raw.jsonl");
const live = Bun.argv.includes("--live");
const rows = existsSync(raw)
  ? readFileSync(raw, "utf8")
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x))
  : [];
const read = (f: string) => readFileSync(f, "utf8");
const files = ["lexer.tenon", "header.tenon"];
const lexer = read("bootstrap/lexer.ten"),
  header = read("bootstrap/header/header.ten");
const command = (...args: string[]) =>
  Bun.spawnSync(args, { cwd: dir, env: { PATH: "" }, timeout: 5000 });
const check = (mode: string, ...extra: string[]) =>
  command(cli, mode, ...files, "--entry", "header.start", ...extra);
function label(src: string) {
  let byte = 0;
  return src
    .split("\n")
    .map((line, i) => {
      const label = i + 1 + "@" + byte + " " + line;
      byte += Buffer.byteLength(line) + 1;
      return label;
    })
    .join("\n");
}
try {
  const put = (text: string) => writeFileSync(join(dir, files[1]), text);
  writeFileSync(join(dir, files[0]), lexer);
  put(header);
  assert.equal(check("emit", "-o", "original.c").exitCode, 0);
  const reference = read(join(dir, "original.c"));
  // Replay each successful patch in the entire self-hosting compiler.
  const modules = "names tree expr exports blocks bindings links scalars emit"
    .split(" ")
    .map((x) => resolve("bootstrap", x, x + ".ten"));
  const regenerate = () => {
    assert.equal(
      command(
        cli,
        "emit",
        ...files,
        ...modules,
        "--entry",
        "emit.start",
        "-o",
        "compiler.c",
      ).exitCode,
      0,
    );
    return read(join(dir, "compiler.c"));
  };
  const fixedPoint = regenerate();
  for (let trial = 1; trial <= 3; trial++)
    for (const task of [0, 1]) {
      const broken =
        task === 0
          ? header.replace(
              "lexer.emit(src, last, previous, at, end)",
              "lexer.emit(src, previous, at, end)",
            )
          : header.replace(
              "var cursor = lexer.skip(list, 0)",
              "val cursor = lexer.skip(list, 0)",
            );
      for (const mode of (trial + task) % 2
        ? ["text", "json"]
        : ["json", "text"]) {
        put(broken);
        const r = check(
          "check",
          ...(mode === "json" ? ["--format", "json"] : []),
        );
        assert.equal(r.exitCode, task === 0 ? 10 : 14);
        const diagnostic = (mode === "json" ? r.stdout : r.stderr)
          .toString()
          .trim();
        const prompt = [
          spec,
          read(join(root, "grammar.ebnf")),
          'Repair one regression in the real Tenon compiler header.tenon. Keep lexer.tenon and the public API unchanged. Restore intended behavior including exact token spans. Lines are numbered from 1 and tagged with starting byte offset after @. Replace exactly one line. No tools. Return only JSON {"line":123,"replacement":"entire corrected line without number"}.',
          "lexer.tenon",
          label(lexer),
          "header.tenon",
          label(broken),
          diagnostic,
        ].join("\n");
        const hash = new Bun.CryptoHasher("sha256")
          .update(prompt)
          .digest("hex");
        let record = rows.find(
          (x) => x.trial === trial && x.task === task && x.mode === mode,
        );
        if (!record && live) {
          const t = performance.now();
          const reply = await ask(prompt, skillPath);
          record = {
            trial,
            task,
            mode,
            revision,
            hash,
            diagnostic,
            ms: Math.round(performance.now() - t),
            ...reply,
          };
          appendFileSync(raw, JSON.stringify(record) + "\n");
        }
        assert.ok(record);
        assert.deepEqual(record.revision, revision);
        assert.equal(record.hash, hash);
        assert.equal(record.diagnostic, diagnostic);
        assert.equal(record.model, "Small");
        assert.equal(record.provider, "x-herald");
        assert.equal(record.thinking, "high");
        assert.ok(record.loaded);
        // Report strict protocol failure even if stripping a single Markdown fence works.
        const fenced = record.answer
          .trim()
          .match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
        let result = "format";
        try {
          const { line, replacement } = JSON.parse(
            fenced?.[1] ?? record.answer,
          );
          const lines = broken.split("\n");
          if (
            Number.isInteger(line) &&
            line > 0 &&
            line <= lines.length &&
            typeof replacement === "string" &&
            !/[\r\n]/.test(replacement)
          ) {
            lines[line - 1] = replacement;
            put(lines.join("\n"));
            result =
              check("emit", "-o", "fixed.c").exitCode !== 0
                ? "rejected"
                : read(join(dir, "fixed.c")) === reference
                  ? "identical"
                  : "different";
          }
        } catch (e) {
          if (!(e instanceof SyntaxError)) throw e;
        }
        if (result === "identical") assert.equal(regenerate(), fixedPoint);
        console.log(
          JSON.stringify({
            trial,
            task,
            mode,
            result: fenced ? "format" : result,
            unfenced: result,
            ms: record.ms,
            output: record.usage.output,
          }),
        );
      }
    }
  if (!live) assert.equal(rows.length, 12);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
