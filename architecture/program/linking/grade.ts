import { strict as assert } from "node:assert";
import { tasks, prompt, reader, scale } from "./tasks";
import { checkFiles } from "../frontend/check";
import { bad } from "../optional/types";
import { readModule } from "../parse";
const parse = (s: string) => readModule(s, true, true, true, true, true);
function declarations(source: string) {
  const m = parse(source);
  return JSON.stringify(
    [
      m.name,
      [...m.imports.keys()],
      [...m.extensions.keys()],
      [...m.functions.values()].map(({ block, ...f }) => f),
      [...m.data.keys()],
      [...m.protocols.keys()],
    ],
    (k, v) => (k === "at" ? undefined : v),
  );
}
export function inspect(i: number, answer: string) {
  let patch;
  try {
    patch = JSON.parse(answer);
    assert.deepEqual(Object.keys(patch).sort(), [...tasks[i].edit].sort());
    for (const k of tasks[i].edit)
      assert(typeof patch[k] === "string" && patch[k].startsWith("module " + k + "\n"));
  } catch {
    return { error: { code: "format", message: "expected requested modules in strict JSON" } };
  }
  const t = tasks[i],
    files = { ...t.files, ...patch };
  const c = checkFiles(files);
  if (c.status !== "ok") return { error: c.error };
  assert.equal(c.warnings.length, 0);
  for (const key of t.edit) {
    const original = (t.files as Record<string, string>)[key];
    assert.equal(declarations(patch[key]), declarations(original));
    assert.deepEqual(patch[key].match(/"[^"]*"/g), original.match(/"[^"]*"/g));
  }
  const outputs: string[] = [];
  if (i !== 2) {
    const tokens = (s: string) => s.match(/"[^"]*"|\w+|=>|->|==|\S/g)!.sort();
    assert.deepEqual(tokens(files.reader), tokens(i === 0 ? reader : t.files.reader!));
    assert.deepEqual(tokens(files.scale), tokens(scale));
    const report = c.interfaces as any;
    const wrapper = report.ordinary.find((r: any) => r.fn === "scale.encode");
    assert.deepEqual(
      wrapper.bindings.map((b: any) => [b.target, b.mode]),
      [["scale.advance", "edit"]],
    );
    assert.deepEqual(wrapper.calls, ["scale.advance", "scale.readRank"]);
    assert.deepEqual(wrapper.protocolUses, ["Ranked.Score.rank"]);
    assert.deepEqual(report.edges, ["reader.inspect -> scale.encode"]);
    assert.deepEqual(report.borrowed.find((x: any) => x.fn === "stream.decode").fields, {
      meta: [0],
      body: i ? [0, 1] : [1],
    });
    for (const [text, header] of [
      ["frame", "xy"],
      ["abcde", "pq"],
    ]) {
      const trial = checkFiles({
        ...files,
        reader: files.reader
          .replace('"frame"', JSON.stringify(text))
          .replace('"xy"', JSON.stringify(header)),
      });
      assert(trial.invokeBranch);
      for (const absent of [false, true])
        for (const failed of [false, true])
          for (const useX of i ? [false, true] : [false]) {
            const r = trial.invokeBranch("reader.inspect", absent, failed, ...(i ? [useX] : []));
            const hit = !absent && !failed;
            const expected = failed
              ? 91
              : absent
                ? 37
                : 5 + (useX ? header : text).charCodeAt(i ? 1 : 2);
            assert.equal(r.value, BigInt(expected));
            assert.equal(r.calls, 1);
            assert.deepEqual(r.scalarCalls, hit ? ["scale.encode"] : []);
            assert.deepEqual(
              r.events,
              failed || (i && absent)
                ? ["drop prefix", "drop data"]
                : ["take prefix", absent ? "drop data" : "take data"],
            );
            outputs.push(String(r.value));
          }
    }
  } else {
    const f = parse(files.consumer).functions.get("fetch")!;
    assert(f.block.some((s) => s.value.op === "?:"));
    for (const [text, backup] of [
      ["seed", "Q"],
      ["lamp", "W"],
    ]) {
      const trial = checkFiles({
        ...files,
        consumer: files.consumer
          .replace('"seed"', JSON.stringify(text))
          .replace('"Q"', JSON.stringify(backup)),
      });
      assert(trial.invoke);
      for (const missing of [true, false])
        for (const failed of [true, false]) {
          const r = trial.invoke("consumer.fetch", [missing, failed]);
          assert.equal(r.stats.calls, 2);
          assert.equal(r.stats.fallbacks, missing && !failed ? 1 : 0);
          assert.equal(
            r.value,
            failed ? bad : BigInt(missing ? backup.charCodeAt(0) : text.charCodeAt(1)),
          );
          assert.equal(r.stats.failure, failed ? "stream.Fault.Malformed" : undefined);
          assert.deepEqual(
            r.stats.events,
            failed
              ? ["drop backup", "drop header", "drop input"]
              : ["take header", "take backup", "take input"],
          );
          outputs.push(r.stats.failure ?? String(r.value));
        }
    }
  }
  return { outputs };
}
export const next = (i: number, answer: string, error: unknown) =>
  prompt(
    i,
    "Previous answer:\n" +
      answer +
      "\nChecker feedback: " +
      JSON.stringify(error) +
      "\nRepair under the original requirements.",
  );
