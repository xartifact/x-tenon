import assert from "node:assert/strict";
import { Lab, original, files } from "../behavior/probes";
import { names } from "./dev";
const l = new Lab();
try {
  l.put(original);
  for (const name of names) {
    const at = String(
      Buffer.byteLength(original[4].split("fn " + name + "(")[0]) + 3,
    );
    const values = { check: [] as number[], query: [] as number[] };
    let bytes = 0;
    for (let i = 0; i < 12; i++) {
      const order: ("check" | "query")[] =
        i % 2 ? ["query", "check"] : ["check", "query"];
      for (const mode of order) {
        const args =
          mode === "query" ? ["--at", files[4], at] : ["--format", "agent"];
        const start = performance.now();
        const result = l.compile(mode, ...args);
        const elapsed = performance.now() - start;
        assert.equal(result.exitCode, 0);
        if (mode === "query") {
          bytes = result.stdout.length;
          assert.equal(
            JSON.parse(result.stdout.toString()).symbol.calls.length,
            name === "node" ? 6 : 4,
          );
        }
        if (i >= 2) values[mode].push(Number(elapsed.toFixed(3)));
      }
    }
    const median = (xs: number[]) => {
      const s = xs.toSorted((a, b) => a - b);
      return Number(((s[4] + s[5]) / 2).toFixed(3));
    };
    console.log(
      JSON.stringify({
        name,
        bytes,
        checkMedianMs: median(values.check),
        queryMedianMs: median(values.query),
        values,
      }),
    );
  }
} finally {
  l.close();
}
