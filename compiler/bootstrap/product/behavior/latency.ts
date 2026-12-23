import { Lab, mutate, tasks } from "./probes";
import assert from "node:assert/strict";
const lab = new Lab();
const modes = ["text", "agent", "suggest"];
const rows = [];
try {
  for (let i = 0; i < 7; i++)
    for (let t = 0; t < tasks.length; t++) {
      lab.put(mutate(t));
      const times: Record<string, number> = {};
      for (const m of modes) {
        const args = m === "text" ? [] : ["--format", "agent"];
        if (m === "suggest") args.push("--suggest");
        const start = performance.now();
        const r = lab.compile("check", ...args);
        times[m] = +(performance.now() - start).toFixed(2);
        assert.equal(r.exitCode, tasks[t].code);
        if (m === "suggest")
          assert.equal(JSON.parse(r.stdout.toString()).suggestions.length, 1);
      }
      if (i) rows.push({ t, ...times });
      modes.push(modes.shift()!);
    }
  const medians = Object.fromEntries(
    modes.map((m) => {
      const a = rows.map((x) => x[m as keyof typeof x]).sort((a, b) => a - b);
      return [m, +((a[11] + a[12]) / 2).toFixed(2)];
    }),
  );
  console.log(JSON.stringify({ medians, rows }, null, 2));
} finally {
  lab.close();
}
