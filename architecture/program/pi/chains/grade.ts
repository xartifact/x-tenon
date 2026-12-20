import { strict as assert } from "node:assert";
import { compile } from "../../check";
import { readModule } from "../../parse";
import { run } from "../../run";
import { files, tasks } from "./tasks";
import { printFn } from "../../../syntax/parse";
export function evaluate(i: number, text: string) {
  const fence =
    text.match(/```/g)?.length === 2 ? /^\s*```(?:tenon)?\s*\n([\s\S]*?)\n```/i.exec(text) : null;
  const body = (fence?.[1] ?? text).trim();
  const src = files(body);
  const r = compile(src, "concise");
  if (!r.accepted) return { body, strict: !fence, error: r.error };
  try {
    const app = readModule(src.app),
      fn = [...app.functions.values()][0];
    const original = [...readModule(files(tasks[i].body).app).functions.values()][0];
    assert(
      app.functions.size === 1 &&
        fn.pub &&
        app.data.size === 0 &&
        app.protocols.size === 0 &&
        !app.implementations.length &&
        !app.mappings.length,
    );
    assert.deepEqual([...app.extensions.keys()], ["lib.shift", "lib.value", "lib.tick"]);
    assert.equal(printFn(fn, "typed"), printFn(original, "typed"));
    const report = r.reports.find((x) => x.fn === "app." + fn.name)!;
    const targets = report.bindings.map((b) => b.target);
    assert(!/\bread\b/.test(body));
    const locals = fn.block.filter((s) => ["val", "var"].includes(s.kind));
    if (i === 0) {
      assert.deepEqual(targets, ["lib.tick", "lib.shift", "lib.shift"]);
      assert.equal(locals.length, 1);
      assert(report.calls.includes("lib.combine"));
      assert.equal(report.bindings.at(-1)!.receiver, "$temp");
    } else if (i === 1) {
      assert.deepEqual(targets, ["lib.shift", "lib.value"]);
      assert(report.bindings.every((b) => b.receiver === "$temp"));
      assert.deepEqual(body.match(/"[^"]*"/g), ['"paper"']);
    } else {
      assert.equal(locals.length, 0);
      assert.deepEqual(body.match(/"[^"]*"/g), ['"paper"', '"label"']);
      assert.deepEqual(report.calls, ["lib.archive", "lib.inspect", "lib.gate"]);
    }
    const outputs = [];
    for (const n of [0, 1, 19, 1024, 1000000]) {
      const probe =
        "module probe import lib import app fn main() -> " +
        original.out +
        " { return app." +
        fn.name +
        "(" +
        n +
        ") }";
      const result = run({ ...src, probe }, "probe.main", 10000, false, "concise");
      if (!result.ok) throw Error("execution failed");
      const expected =
        i === 0
          ? String(2 * n + 7)
          : i === 1
            ? String(n + 6)
            : n === 0
              ? { tag: "err", value: "Issue.Bad" }
              : { tag: "ok", value: String(n + 4) };
      assert.deepEqual(result.value, expected);
      const events = result.events
        .filter((e) => e.action !== "own")
        .map((e) => [e.action, e.id, e.fn]);
      const key = "app." + fn.name;
      const archive = ["drop", 1, "lib.archive"];
      assert.deepEqual(
        events,
        i === 0
          ? []
          : i === 1
            ? [["create", 1, key], ["read", 1, key], ["take", 1, key], archive]
            : [
                ["create", 1, key],
                ["take", 1, key],
                ["create", 2, key],
                ["read", 2, key],
                ["drop", 2, key],
                n ? archive : ["drop", 1, key],
              ],
      );
      outputs.push(result.value);
    }
    return { body, strict: !fence, outputs };
  } catch (err) {
    return { body, strict: !fence, failed: String(err) };
  }
}
