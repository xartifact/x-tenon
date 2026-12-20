import { build } from "../views/model";
import { decl, pair, client, tasks } from "./tasks";
import { strict as assert } from "node:assert";
export function compare() {
  const counts = { safeBoth: 0, onlyFields: 0, unsafeBoth: 0 };
  const options = [
    ["x", "x"],
    ["y", "y"],
    ["x | y", "pick(flag, x, y)"],
  ];
  for (const [h, hx] of options)
    for (const [t, tx] of options)
      for (const key of ["head", "tail"])
        for (const root of ["a", "b"])
          for (const action of ["take", "edit"]) {
            const lib =
              decl +
              "pub fn make(x: read Bytes, y: read Bytes, flag: Bool) -> view Pair from (head: " +
              h +
              ", tail: " +
              t +
              ") { return Pair(" +
              hx +
              ", " +
              tx +
              ") }";
            const op =
              action === "take" ? "release(take " + root + ")" : "touch(edit " + root + ")";
            const app =
              'module app import lib pub fn run(flag: Bool) -> U64 { var a = "abcd" var b = "wxyz" val p = lib.make(b,a,flag) ' +
              op +
              " return byte(p." +
              key +
              ",0) }";
            const files = { lib, app };
            const fields = build(files, "fields"),
              whole = build(files, "whole");
            const source = root === "b" ? "x" : "y",
              selected = key === "head" ? h : t;
            assert.equal(fields.accepted, !selected.includes(source));
            assert.equal(whole.accepted, !(h + t).includes(source));
            for (const result of [fields, whole]) {
              if (!result.accepted) {
                assert.equal(result.error.code, "conflict");
                continue;
              }
              for (const flag of [true, false])
                assert.equal(
                  result.invoke("app.run", [flag]).value,
                  selected === "x" || (selected.includes("|") && flag) ? 119n : 97n,
                );
            }
            if (whole.accepted) counts.safeBoth++;
            else if (fields.accepted) counts.onlyFields++;
            else counts.unsafeBoth++;
          }
  return counts;
}
if (import.meta.main) {
  const demo = {
    lib: pair,
    app: client
      .replace(" val child = slice(p.tail, 1, 3)\n", "")
      .replace(" val n", " val child = slice(p.tail, 1, 3)\n val n"),
  };
  function inspect(files: Record<string, string>, profile: "fields" | "whole") {
    const c = build(files, profile);
    return c.accepted ? c.summaries : c.error;
  }
  console.log(
    JSON.stringify(
      {
        counts: compare(),
        demo,
        fields: inspect(demo, "fields"),
        whole: inspect(demo, "whole"),
        initial: tasks.map((t) => inspect(t.files, "fields")),
      },
      null,
      2,
    ),
  );
}
