import { build } from "../views/model";
import { full, run, tasks } from "./tasks";
import { strict as assert } from "node:assert";
import { bad } from "./types";
export function matrix() {
  const counts = { accepted: 0, conflict: 0, ended: 0 };
  for (const key of ["head", "tail"])
    for (const fallback of ["a", "b", "backup"])
      for (const owner of ["a", "b", "backup"])
        for (const slot of [0, 1, 2]) {
          const steps = ["val chosen = p?." + key + " ?: " + fallback, "val n = byte(chosen,0)"];
          steps.splice(slot, 0, "release(take " + owner + ")");
          const app =
            run.slice(0, run.indexOf(" release(take b)")) + steps.join("\n") + "\n return ok(n)\n}";
          const c = build({ lib: full, app }, "optional");
          const blocked =
            slot < 2 && (owner === fallback || owner === (key === "head" ? "b" : "a"));
          assert.equal(c.accepted, !blocked);
          if (!c.accepted) {
            const reason =
              slot === 0 && owner === fallback && owner !== (key === "head" ? "b" : "a")
                ? "ended"
                : "conflict";
            assert.equal(c.error.code, reason);
            counts[reason]++;
            continue;
          }
          counts.accepted++;
          for (const missing of [false, true])
            for (const broken of [false, true]) {
              const r = c.invoke("app.run", [missing, broken]);
              const expected = broken
                ? bad
                : missing
                  ? fallback === "a"
                    ? 97n
                    : fallback === "b"
                      ? 119n
                      : 75n
                  : key === "head"
                    ? 119n
                    : 98n;
              assert.equal(r.value, expected);
              assert.equal(r.stats.events!.length, 3);
              assert.deepEqual(r.stats.events!.map((x) => x.split(" ")[1]).sort(), [
                "a",
                "b",
                "backup",
              ]);
            }
        }
  return counts;
}
if (import.meta.main) {
  const c = build({ lib: full, app: run }, "optional");
  assert(c.accepted);
  const cases = [];
  for (const missing of [false, true])
    for (const broken of [false, true]) {
      const { value, stats } = c.invoke("app.run", [missing, broken]);
      cases.push({
        missing,
        broken,
        result: value === bad ? "err(Issue.Bad)" : "ok(" + String(value) + ")",
        stats,
      });
    }
  console.log(
    JSON.stringify(
      {
        cases,
        matrix: matrix(),
        before: tasks.map((t) => {
          const p = build(t.files, "optional");
          assert(!p.accepted);
          return p.error;
        }),
        summaries: c.summaries,
      },
      null,
      2,
    ),
  );
}
