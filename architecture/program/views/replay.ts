import { strict as assert } from "node:assert";
import { build } from "./model";
import { lib, tasks, prompt, initial, client, newAPI } from "./tasks";
import { ask } from "../pi/advanced/agent";
import { readModule } from "../parse";
import { appendFileSync } from "node:fs";
type Files = Record<string, string>;
export function grade(i: number, files: Files) {
  const c = build(files);
  if (!c.accepted) return { error: c.error };
  try {
    const summary = (id: string) => c.summaries.find((s) => s.fn === id)!;
    if (i === 2) {
      assert.equal(files.sections, newAPI);
      const statements = (src: string) => {
        const m = readModule(src, true);
        const canonical = (item: unknown) =>
          JSON.stringify(item, (k, v) => (k === "at" ? undefined : v));
        return [
          m.name,
          [...m.imports.keys()],
          ...[...m.functions.values()].map(({ block, ...signature }) => {
            const body = block.map(canonical);
            return [canonical(signature), signature.name === "run" ? body.sort() : body];
          }),
        ];
      };
      assert.deepEqual(statements(files.app), statements(client));
      assert.deepEqual(summary("app.relay").origins, ["first", "second"]);
      assert.equal(summary("app.relay").mode, "inferred");
      const main = [true, false].map((flag) => String(c.invoke("app.run", [flag]).value));
      assert.deepEqual(main, ["51", "99"]);
      return { main, origins: summary("app.relay").origins };
    }
    const app = readModule(files.app, true),
      sections = readModule(files.sections, true);
    const api = (m: typeof app) =>
      [...m.functions.values()]
        .filter((f) => f.pub)
        .map((f) => f.name)
        .sort();
    assert.deepEqual(api(app), i ? ["choose", "run"] : ["main"]);
    assert.deepEqual(api(sections), i ? ["trim"] : ["trim", "window"]);
    assert.equal(app.functions.size, i ? 2 : 1);
    assert.equal(sections.functions.size, i ? 1 : 2);
    const entry = i ? "app.run" : "app.main",
      target = i ? "app.choose" : "sections.window";
    const method = summary(target);
    assert.deepEqual(method.params, ["Bytes", "Bytes", i ? "Bool" : "U64"]);
    assert.deepEqual(method.origins, i ? ["a", "b"] : ["data"]);
    assert(method.calls.includes("sections.trim"));
    assert.deepEqual(summary(entry).calls, [target]);
    const ops = summary(entry).ops;
    const at = (op: string) => {
      const j = ops.indexOf(op);
      assert(j >= 0, op);
      return j;
    };
    const firstUse = ops.findIndex((op) => op.startsWith("use "));
    if (!i) {
      assert(at("write aux") < firstUse && firstUse < at("write data"));
      assert(at("drop aux") > at("write aux") && at("drop data") > at("write data"));
    } else {
      assert.deepEqual(files.sections, lib);
      assert(ops.filter((op) => op.startsWith("loan ")).length >= 2);
      assert(at("drop first") > firstUse && at("drop second") > firstUse);
    }
    assert.deepEqual(
      files.app.match(/"[^"]*"/g),
      i ? ['"abcde"', '"uvwxy"'] : ['"abcdef"', '"uvw"'],
    );
    const main = (i ? [[true], [false]] : [[]]).map((args) => {
      const r = c.invoke(entry, args);
      assert.equal(r.stats.owners, 2);
      return String(r.value);
    });
    assert.deepEqual(main, i ? ["99", "119"] : ["99"]);
    let probes = 0;
    for (const len of [5, 17, 4096, 1048576]) {
      const a = new Uint8Array(len + 6).subarray(3, len + 3),
        b = new Uint8Array(len + 2).subarray(1, len + 1);
      a.fill(23);
      b.fill(71);
      for (const flag of [true, false]) {
        const end = flag ? len : 5,
          owner = i && !flag ? b : a,
          off = i ? 1 : 2;
        const r = c.invoke(target, [a, b, i ? flag : BigInt(end)]);
        assert(typeof r.value === "object" && r.value.shares(owner, off));
        assert.equal(r.value.length, i ? 4 : end - 2);
        assert.equal(r.value.byte(0n), BigInt(owner[off]));
        assert.equal(r.stats.owners, 0);
        const trim = c.invoke("sections.trim", [b, BigInt(end)]).value;
        assert(typeof trim === "object" && trim.shares(b, 1) && trim.length === end - 1);
        probes++;
      }
    }
    return { main, probes, origins: method.origins };
  } catch (e) {
    return { failed: String(e) };
  }
}
export function decode(i: number, answer: string, prior: Files) {
  const m = /^\s*```(?:json)?\s*\n([\s\S]*?)\n```\s*$/i.exec(answer);
  try {
    const obj = JSON.parse(m?.[1] ?? answer);
    assert.deepEqual(Object.keys(obj).sort(), i ? ["app"] : ["app", "sections"]);
    for (const [k, v] of Object.entries(obj))
      assert(typeof v === "string" && v.startsWith("module " + k + "\n"));
    return { strict: !m, files: { ...prior, ...obj } as Files };
  } catch {
    return {
      strict: false,
      files: prior,
      error: {
        code: "format",
        message: "Return exactly the requested JSON object of complete modules.",
      },
    };
  }
}
if (import.meta.main) {
  const path = Bun.argv[2] ?? "views/results.jsonl",
    rows = (await Bun.file(path).text())
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x));
  let count = 0;
  for (const [i, t] of tasks.entries()) {
    let files: Files = t.files,
      feedback = initial(i);
    for (let round = 1; round <= 3; round++) {
      const question = prompt(i, files, feedback);
      let row = rows.find((r) => r.id === t.id && r.round === round);
      if (!row && round > 1 && Bun.argv[3] === "--repair") {
        row = { id: t.id, question, round, ...(await ask(question)) };
        rows.push(row);
        appendFileSync(path, JSON.stringify(row) + "\n");
      }
      assert(
        row &&
          row.provider === "x-herald" &&
          row.model === "Small" &&
          row.loaded &&
          row.thinking === "high",
      );
      assert.equal(row.question, question);
      count++;
      const decoded = decode(i, row.answer, files);
      files = decoded.files;
      const score = decoded.error ? { error: decoded.error } : grade(i, files);
      console.log(
        JSON.stringify({ id: t.id, round, strict: decoded.strict, ...score, usage: row.usage }),
      );
      if (!score.error) break;
      feedback =
        "Checker rejected your answer. Repair the current files. " + JSON.stringify(score.error);
    }
  }
  assert.equal(rows.length, count);
}
