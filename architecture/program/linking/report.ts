import { strict as assert } from "node:assert";
import { checkFiles } from "../frontend/check";
import { reader, stream, scale, tasks } from "./tasks";

const names = [
  ["reader", "stream", "scale", "inspect", "decode", "Frame", "Fault", "meta", "body", "encode"],
  [
    "client",
    "source",
    "calc",
    "summarize",
    "locate",
    "Window",
    "ParseError",
    "header",
    "payload",
    "convert",
  ],
  ["ui", "wire", "cost", "render", "scan", "SliceSet", "Problem", "first", "second", "price"],
  ["app", "lib", "tools", "run", "lookup", "Pair", "Issue", "head", "tail", "adjust"],
];
export function renames() {
  const checks = [];
  for (const group of names) {
    const map = new Map(names[0].map((k, i) => [k, group[i]]));
    const transform = (s: string) => s.replace(/\b[A-Za-z_]\w*\b/g, (w) => map.get(w) ?? w);
    const modules = [reader, stream, scale].map(transform);
    const entry = group[0] + "." + group[3];
    let paths = 0;
    for (const order of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const inputs = Object.fromEntries(
        order.map((index, i) => ["slot" + i + ".tenon", modules[index]]),
      );
      const c = checkFiles(inputs);
      assert(c.invokeBranch);
      for (const absent of [false, true])
        for (const failed of [false, true]) {
          const r = c.invokeBranch(entry, absent, failed);
          assert.equal(r.value, failed ? 91n : absent ? 37n : 102n);
          assert.deepEqual(
            r.events,
            failed
              ? ["drop prefix", "drop data"]
              : ["take prefix", absent ? "drop data" : "take data"],
          );
          assert.deepEqual(r.scalarCalls, failed || absent ? [] : [group[2] + "." + group[9]]);
          paths++;
        }
      const file = "slot" + order.indexOf(1) + ".tenon";
      const expanded = checkFiles({
        ...inputs,
        [file]: transform(stream.replace("body: y", "body: x | y")),
      });
      assert.equal(expanded.status, "invalid");
      assert.equal(expanded.error?.code, "conflict");
      assert.equal(expanded.error?.file, "slot" + order.indexOf(0) + ".tenon");
    }
    checks.push({ entry, orders: 6, paths, invalidations: 6 });
  }
  return checks;
}
export const consumer = tasks[2].files.consumer!.replace(
  "empty, failed)\n}",
  "empty, failed)?\n release(take header)\n val selected = item?.body ?: backup\n val n = byte(selected, 0)\n release(take backup)\n release(take input)\n return ok(n)\n}",
);
if (import.meta.main) {
  const c = checkFiles({ reader, scale, stream });
  assert(c.invokeBranch);
  const runs = [];
  for (const empty of [false, true])
    for (const failed of [false, true]) {
      const r = c.invokeBranch("reader.inspect", empty, failed);
      runs.push({ empty, failed, ...r, value: String(r.value) });
    }
  const d = checkFiles(tasks[1].files as Record<string, string>);
  assert.equal(d.error?.code, "conflict");
  console.log(
    JSON.stringify(
      { runs, renames: renames(), upgrade: d.error, interfaces: c.interfaces },
      null,
      2,
    ),
  );
}
