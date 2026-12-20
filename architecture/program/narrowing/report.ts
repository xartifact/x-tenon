import { strict as assert } from "node:assert";
import { compile } from "./model";
import { tasks, first, nested, code } from "./tasks";
import { plain, full, simple } from "../optional/tasks";
import { build } from "../views/model";
export const prefix = first.slice(0, first.indexOf(" release(take b)"));
export function matrix() {
  const totals = { accepted: 0, blocked: 0 };
  for (const key of ["head", "tail"])
    for (const root of ["a", "b"])
      for (const swap of [false, true])
        for (const widened of [false, true])
          for (const early of [false, true])
            for (const consumeAbsent of [false, true]) {
              const lib = widened
                ? plain.replace("head: x, tail: y", "head: x | y, tail: x | y")
                : plain;
              const entry = swap ? prefix.replace("lookup(b, a", "lookup(a, b") : prefix;
              const release = "release(take " + root + ")";
              const present = ["val n = byte(q." + key + ",0)", "return n"];
              present.splice(early ? 0 : 1, 0, release);
              const app =
                entry +
                " match p { some(q) => { " +
                present.join(" ") +
                " } none => { " +
                (consumeAbsent ? release : "") +
                " return 0 } } }";
              const c = compile({ lib, app });
              const used = (key === "head") !== swap ? "b" : "a";
              assert.equal(c.accepted, !(early && (widened || root === used)));
              if (!c.accepted) {
                assert.equal(c.error.code, "conflict");
                totals.blocked++;
                continue;
              }
              totals.accepted++;
              const hit = c.invoke(false),
                miss = c.invoke(true);
              assert.equal(
                hit.value,
                BigInt((used === "b" ? "wxyz" : "abcd").charCodeAt(key === "head" ? 0 : 1)),
              );
              assert.equal(miss.value, 0n);
              assert.equal(miss.events.includes("take " + root), consumeAbsent);
            }
  return totals;
}
export function compare() {
  const start = simple.slice(0, simple.indexOf(" val chosen"));
  const forms = {
    guard: "if p == none { return byte(backup, 1) } return byte(p.tail, 0)",
    match: "val n = match p { some(q) => byte(q.tail, 0) none => byte(backup, 1) } return n",
    safe: "val chosen = p?.tail ?: slice(backup, 1, 3) return byte(chosen, 0)",
  };
  return Object.entries(forms).map(([id, body]) => {
    const app = start + body + "\n}";
    const c = id === "safe" ? build({ lib: plain, app }, "optional") : compile({ lib: plain, app });
    assert(c.accepted);
    const outputs = [false, true].map((missing) => {
      if ("traces" in c) {
        const r = c.invoke(missing);
        assert.equal(r.calls, 1);
        return String(r.value);
      }
      const r = c.invoke("app.run", [missing]);
      assert.equal(r.stats.calls, 2);
      return String(r.value);
    });
    assert.deepEqual(outputs, ["98", "76"]);
    return { id, body, characters: body.length, outputs };
  });
}
if (import.meta.main) {
  const diagnostics = tasks.map((t) => {
    const c = compile(t.files);
    assert(!c.accepted);
    return c.error;
  });
  const traces = [{ app: first, lib: plain }, { app: nested, lib: full }, { app: code }].map(
    (files) => {
      const c = compile(files);
      assert(c.accepted);
      return c.traces;
    },
  );
  console.log(
    JSON.stringify(
      {
        diagnostics,
        branchLifetime: branchLifetime(),
        compare: compare(),
        matrix: matrix(),
        traces,
      },
      null,
      2,
    ),
  );
}
export function branchLifetime() {
  const pre = simple.slice(0, simple.indexOf(" val chosen"));
  const joined =
    pre +
    ` val chosen = p?.tail ?: slice(backup, 1, 3)
 release(take backup)
 return byte(chosen,0)
}`;
  const split =
    pre +
    ` match p {
  some(q) => { release(take backup) return byte(q.tail,0) }
  none => { release(take a) return byte(backup,1) }
 }
}`;
  const a = build({ app: joined, lib: plain }, "optional"),
    b = compile({ app: split, lib: plain });
  assert(!a.accepted && a.error.code === "conflict");
  assert(b.accepted);
  const paths = [false, true].map((flag) => {
    const r = b.invoke(flag);
    return { ...r, value: String(r.value) };
  });
  assert.deepEqual(
    paths.map((r) => r.value),
    ["98", "76"],
  );
  return { joined, split, diagnostic: a.error, paths };
}
