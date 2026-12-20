import { strict as assert } from "node:assert";
import { compile } from "../../check";
import { run } from "../../run";
import { readModule } from "../../parse";
import { printFn } from "../../../syntax/parse";
import { execute, initial, readLogs } from "./loop";
import type { Case, Files } from "./cases";

export function verify(c: Case, files: Files) {
  const compiled = compile(files);
  if (!compiled.accepted) throw Error(compiled.error.code);
  const refactor = c.name === "refactor",
    evolution = c.name === "evolution",
    repair = c.name === "repair",
    upgrade = c.name === "upgrade";
  const entry = refactor
    ? "shop.quote"
    : evolution
      ? "app.score"
      : repair
        ? "app.finish"
        : "app.submit";
  for (const [id, src] of Object.entries(c.files)) {
    const before = readModule(src),
      after = readModule(files[id]);
    assert.equal(after.name, id);
    if (!c.editable.includes(id)) assert.equal(files[id], src);
    const signatures = (m: typeof before) =>
      [...m.functions.values()]
        .filter((f) => f.pub)
        .map((f) => printFn(f, "typed"))
        .sort();
    const expected = signatures(before).map((s) =>
      refactor
        ? s.replace("fn credit(", "fn deposit(")
        : c.name === "transfer"
          ? s.replace("process(doc: read", "process(doc: take")
          : s,
    );
    assert.deepEqual(signatures(after), expected.sort());
    if (evolution) {
      assert.deepEqual([...before.imports.keys()].sort(), [...after.imports.keys()].sort());
      assert.deepEqual([...before.extensions.keys()].sort(), [...after.extensions.keys()].sort());
    }
  }
  const report = (fn: string) => compiled.reports.find((r) => r.fn === fn)!;
  const bindings = (fn: string) => report(fn).bindings.map((b) => b.target);
  if (refactor) {
    assert(!readModule(files.bank).functions.has("credit"));
    assert(report(entry).calls.includes("billing.bill"));
    assert.deepEqual(bindings("billing.bill"), ["bank.deposit"]);
    assert.deepEqual(bindings(entry), ["bank.deposit", "bank.balance"]);
  } else if (evolution) {
    assert.deepEqual(report(entry).calls, ["legacy.rank", "fresh.record", "fresh.rank"]);
    assert.deepEqual(bindings(entry), ["fresh.record"]);
  } else if (repair) {
    assert.deepEqual(bindings(entry), ["tools.merge", "audit.inspect", "audit.archive"]);
  } else {
    assert(!readModule(files.app).imports.has("audit"));
    assert.deepEqual(report(entry).calls, ["desk.process"]);
    assert.deepEqual(bindings("desk.process"), [
      upgrade ? "audit.preview" : "audit.inspect",
      "audit.archive",
    ]);
  }
  if (!refactor) {
    const literals = files.app.match(/"[^"\n]*"/g);
    assert.deepEqual(
      literals,
      evolution ? ['"batch"'] : repair ? ['"invoice"', '"ledger"'] : ['"invoice"'],
    );
  }
  const outputs = [];
  for (const [n, d] of [
    [0, 0],
    [1, 7],
    [83, 2],
    [4096, 22],
    [987654, 344],
  ]) {
    const main =
      "module probe import " +
      entry.split(".")[0] +
      " fn main() -> U64 { return " +
      entry +
      "(" +
      n +
      (refactor ? ", " + d : "") +
      ") }";
    const r = run({ ...files, probe: main }, "probe.main");
    if (!r.ok) throw Error(JSON.stringify(r.error));
    assert.equal(r.value, String(n + (refactor ? d + 2 : evolution ? 14 : 3)));
    const ops = r.events
      .filter((e) => ["read", "edit", "take", "drop"].includes(e.action))
      .map((e) => [e.action, e.id, e.fn]);
    const expected = refactor
      ? []
      : evolution
        ? [
            ["read", 1, entry],
            ["edit", 1, entry],
            ["read", 1, entry],
            ["drop", 1, entry],
          ]
        : repair
          ? [
              ["read", 1, entry],
              ["edit", 2, entry],
              ["read", 1, entry],
              ["take", 1, entry],
              ["drop", 1, "audit.archive"],
              ["drop", 2, entry],
            ]
          : [
              ["take", 1, entry],
              ["read", 1, "desk.process"],
              ["take", 1, "desk.process"],
              ["drop", 1, "audit.archive"],
            ];
    assert.deepEqual(ops, expected);
    assert.equal(
      r.events.filter((e) => e.action === "create").length,
      refactor ? 0 : repair ? 2 : 1,
    );
    outputs.push(r.value);
  }
  return outputs;
}
if (import.meta.main) {
  const logs = readLogs(Bun.argv[2] ?? "pi/advanced/results.jsonl");
  const completed = await execute(logs);
  for (const { c, files, attempts } of completed) {
    const start = initial(c);
    let outcome;
    try {
      outcome = { outputs: verify(c, files) };
    } catch (e) {
      outcome = { failed: String(e) };
    }
    console.log(JSON.stringify({ name: c.name, start, attempts, ...outcome }));
  }
}
