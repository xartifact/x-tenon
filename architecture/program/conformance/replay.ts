import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readModule } from "../parse";
import { compile } from "../check";
import { run } from "../run";
import { build } from "../views/model";
import { bad } from "../optional/types";
import { compile as branches } from "../narrowing/model";
import { tasks, prompt, revision, spec } from "./tasks";
import { decode, diagnose, repair } from "./compiler";

function surface(src: string, i: number) {
  const m = readModule(src, true, true, true, i !== 0, i === 2);
  const signatures = [...m.functions.values()].map(
    ({ block, at, fieldFrom, ...signature }) => signature,
  );
  return JSON.parse(
    JSON.stringify(
      [
        m.name,
        [...m.imports.keys()],
        [...m.extensions.keys()],
        signatures,
        [...m.data.values()].map((d) => [d.name, d.kind, d.fields]),
      ],
      (k, v) => (k === "at" ? undefined : v),
    ),
  );
}
export function checkAnswer(i: number, answer: string) {
  const { files: f, strict } = decode(i, answer);
  assert(strict);
  for (const key of ["lib", "app"] as const)
    assert.deepEqual(surface(f[key], i), surface(tasks[i].files[key], i));
  const outputs: string[] = [];
  if (i === 0) {
    const c = compile(f, "concise");
    assert(c.accepted);
    const job = c.reports.find((r) => r.fn === "app.submit")!;
    assert.deepEqual(
      job.bindings.map((b) => [b.target, b.mode]),
      [
        ["lib.advance", "edit"],
        ["lib.score", "read"],
      ],
    );
    assert.deepEqual([...job.calls].sort(), [
      "lib.advance",
      "lib.archive",
      "lib.score",
      "lib.verify",
    ]);
    assert.equal(job.routes.length, 1);
    assert.deepEqual(f.app.match(/"[^"]*"/g), ['"admit"']);
    for (const n of [0, 1, 7, 999, 1000000]) {
      const probe =
        "module probe import app import lib fn main() -> Result<U64, Issue> { return app.submit(" +
        n +
        ") }";
      const r = run({ ...f, probe }, "probe.main", 10000, false, "concise");
      assert(r.ok);
      assert.deepEqual(
        r.value,
        n ? { tag: "ok", value: String(n + 13) } : { tag: "err", value: "Issue.Invalid" },
      );
      assert.deepEqual(
        r.events.filter((e) => e.action !== "own").map((e) => [e.action, e.fn, e.id]),
        n
          ? [
              ["create", "app.submit", 1],
              ["take", "app.submit", 1],
              ["drop", "lib.archive", 1],
            ]
          : [
              ["create", "app.submit", 1],
              ["drop", "app.submit", 1],
            ],
      );
      outputs.push(String((r.value as { value: string }).value));
    }
  } else if (i === 1) {
    assert.deepEqual(f.app.match(/"[^"]*"/g), ['"delta"', '"xy"', '"PLAY"']);
    assert(!f.lib.includes('"'));
    for (const [source, backup] of [
      ["delta", "PLAY"],
      ["abcdef", "wxyz"],
    ]) {
      const c = build(
        {
          ...f,
          app: f.app
            .replace('"delta"', JSON.stringify(source))
            .replace('"PLAY"', JSON.stringify(backup)),
        },
        "optional",
      );
      assert(c.accepted);
      assert.deepEqual(c.summaries.find((s) => s.fn === "lib.lookup")!.fields, {
        head: [1],
        tail: [0],
      });
      const ops = c.summaries.find((s) => s.fn === "app.run")!.ops;
      assert.equal(ops.indexOf("drop spare"), ops.indexOf("loan p.tail read source") + 1);
      const x = new Uint8Array(512).subarray(5),
        y = new Uint8Array(4096).subarray(9);
      const v = c.invoke("lib.lookup", [x, y, false, false]).value;
      assert(
        typeof v === "object" &&
          "head" in v &&
          v.head.shares(y, 0) &&
          v.head.length === 2 &&
          v.tail.shares(x, 1) &&
          v.tail.length === 3,
      );
      for (const missing of [false, true])
        for (const broken of [false, true]) {
          const r = c.invoke("app.run", [missing, broken]);
          assert.equal(r.stats.calls, 2);
          assert.equal(r.stats.owners, 3);
          assert.equal(r.stats.fallbacks, missing && !broken ? 1 : 0);
          assert.deepEqual(
            r.stats.events,
            broken
              ? ["drop backup", "drop spare", "drop source"]
              : ["take spare", "take backup", "take source"],
          );
          assert.equal(
            r.value,
            broken ? bad : BigInt(missing ? backup.charCodeAt(3) : source.charCodeAt(2)),
          );
          outputs.push(r.value === bad ? "Issue.Bad" : String(r.value));
        }
    }
  } else {
    assert.deepEqual(f.app.match(/"[^"]*"/g), ['"north"', '"XZ"']);
    const match = readModule(f.app, false, false, true, false, true)
      .functions.get("run")!
      .block.at(-1)!;
    assert.equal(match.kind, "match");
    assert.deepEqual(
      match
        .arms!.find((a) => a.tag === "ok")!
        .body.slice(0, 2)
        .map((s) => s.kind),
      ["call", "if"],
    );
    for (const data of ["north", "southward", "12345"]) {
      const c = branches({ ...f, app: f.app.replace('"north"', JSON.stringify(data)) });
      assert(c.accepted);
      for (const missing of [false, true])
        for (const broken of [false, true]) {
          const r = c.invoke(missing, broken);
          assert.equal(r.calls, 1);
          assert.equal(r.value, BigInt(broken ? 81 : missing ? 37 : data.charCodeAt(2)));
          assert.deepEqual(
            r.events,
            broken
              ? ["drop side", "drop data"]
              : missing
                ? ["take side", "drop data"]
                : ["take side", "take data"],
          );
          outputs.push(String(r.value));
        }
    }
  }
  return outputs;
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export async function replay(path: string, legacy: boolean) {
  const rows = (await Bun.file(path).text())
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  const archived = legacy || path === "conformance/revision.jsonl";
  const old = await Bun.file(legacy ? "conformance/draft1.json" : "conformance/draft2.json").json();
  const snapshot = archived ? { draft: hash(old.spec), skill: hash(old.skill) } : revision;
  const doc = archived ? old.spec : spec;
  const baseline = await Bun.file("conformance/baseline.json").json();
  let seen = 0;
  for (const [i, t] of tasks.entries()) {
    const trials = rows.filter((r) => r.id === t.id);
    assert(trials.length >= 1 && trials.length <= 3);
    let question = prompt(i, "", doc);
    for (const [j, r] of trials.entries()) {
      assert(
        question &&
          r.loaded &&
          r.provider === "x-herald" &&
          r.model === "Small" &&
          r.thinking === "high" &&
          r.question === question &&
          r.round === j + 1,
      );
      assert.deepEqual(r.revision, snapshot);
      const diagnostic = diagnose(i, r.answer, legacy);
      if (legacy && !j) assert.deepEqual({ id: t.id, diagnostic }, baseline[i]);
      const current = diagnose(i, r.answer);
      const outputs = current ? undefined : checkAnswer(i, r.answer);
      console.log(
        JSON.stringify({
          id: r.id,
          round: r.round,
          original: diagnostic?.code ?? "pass",
          current: current?.code ?? "pass",
          outputs,
          usage: r.usage,
        }),
      );
      seen++;
      question = diagnostic ? repair(i, r.answer, diagnostic, doc) : "";
    }
    assert.equal(question, "");
  }
  assert.equal(seen, rows.length);
}
if (import.meta.main)
  await replay(Bun.argv[2] ?? "conformance/revision.jsonl", Bun.argv.includes("--legacy"));
