import { strict as assert } from "node:assert";
import { checkFiles } from "./check";
import { tasks, prompt } from "./tasks";
import { checkAnswer } from "../conformance/replay";
import { bad } from "../optional/types";
export function inspect(i: number, answer: string) {
  let patch;
  try {
    patch = JSON.parse(answer);
    assert.deepEqual(Object.keys(patch).sort(), [...tasks[i].edit].sort());
    for (const k of tasks[i].edit)
      assert(typeof patch[k] === "string" && patch[k].startsWith("module " + k + "\n"));
  } catch {
    return {
      error: { code: "format", message: "Return strict JSON with complete requested modules." },
    };
  }
  const files = { ...tasks[i].files, ...patch };
  const c = checkFiles(files);
  if (c.status !== "ok") return { error: c.error };
  const outputs = i === 3 ? project(files) : checkAnswer(i, answer);
  if (c.warnings.length) return { outputs, error: c.warnings[0] };
  return { outputs };
}
function project(files: { lib: string; app: string }) {
  const result: string[] = [];
  assert.deepEqual(files.app.match(/"[^"]*"/g), ['"tango"', '"up"', '"X"']);
  assert(!files.lib.includes('"'));
  for (const [text, spare] of [
    ["tango", "X"],
    ["7890", "K"],
  ]) {
    const c = checkFiles({
      ...files,
      app: files.app.replace('"tango"', JSON.stringify(text)).replace('"X"', JSON.stringify(spare)),
    });
    assert(c.status === "ok" && c.invoke);
    const [make, lookup, run] = c.interfaces as {
      fn: string;
      fields?: Record<string, number[]>;
      calls: string[];
      ops: string[];
    }[];
    assert.deepEqual([make.fn, lookup.fn, run.fn], ["lib.make", "lib.lookup", "app.run"]);
    assert.deepEqual(make.fields, { head: [0], tail: [1] });
    assert.deepEqual(lookup.fields, { head: [1], tail: [0] });
    assert.deepEqual(lookup.calls, ["lib.make"]);
    assert.deepEqual(run.calls, ["lib.lookup"]);
    assert.equal(run.ops.indexOf("drop right"), run.ops.indexOf("loan p.tail read left") + 1);
    const a = new Uint8Array(64).subarray(3),
      b = new Uint8Array(50).subarray(7);
    const p = c.invoke("lib.lookup", [a, b, false, false]).value;
    assert(
      typeof p === "object" &&
        "head" in p &&
        p.head.shares(b, 0) &&
        p.tail.shares(a, 2) &&
        p.tail.length === 2 &&
        p.head.length === 2,
    );
    for (const missing of [false, true])
      for (const broken of [false, true]) {
        const r = c.invoke("app.run", [missing, broken]);
        assert.equal(
          r.value,
          broken ? bad : BigInt(missing ? spare.charCodeAt(0) : text.charCodeAt(2)),
        );
        assert.deepEqual(
          r.stats.events,
          broken
            ? ["drop spare", "drop right", "drop left"]
            : ["take right", "take spare", "take left"],
        );
        assert.equal(r.stats.fallbacks, missing && !broken ? 1 : 0);
        assert.equal(r.stats.calls, broken || missing ? 2 : 3);
        result.push(r.value === bad ? "Issue.Bad" : String(r.value));
      }
  }
  return result;
}
export function next(i: number, answer: string, error: unknown) {
  return prompt(
    i,
    "Previous submission:\n" +
      answer +
      "\nFront end diagnostic: " +
      JSON.stringify(error) +
      "\nRepair the submission under the same requirements.",
  );
}
