import { strict as a } from "node:assert";
import { parse, shape, styles, type Fn, type Style } from "./parse";
import { grade } from "./bench";
const tables = [];
function classify(answer: string, style: Style, target: string) {
  let d;
  try {
    d = parse(answer, style);
  } catch {
    return ["syntax"];
  }
  if (d.length !== 1 || d[0].kind !== "fn" || d[0].body) return ["form"];
  const wanted = parse(target, "prefix")[0] as Fn;
  const got = d[0];
  const diffs: string[] = [];
  if (got.name !== wanted.name) diffs.push("name");
  if (got.generic !== wanted.generic) diffs.push("generic");
  if (got.params.length !== wanted.params.length) diffs.push("arity");
  for (const [i, p] of got.params.entries()) {
    const v = wanted.params[i];
    if (!v) continue;
    if (p.name !== v.name) diffs.push("paramName");
    if (p.type !== v.type) diffs.push("paramType");
    if (p.mode !== v.mode) diffs.push("mode");
  }
  if (got.out !== wanted.out) diffs.push("out");
  const indices = (f: Fn) =>
    f.from
      .map((x) => f.params.findIndex((p) => p.name === x))
      .sort()
      .join(",");
  if (indices(got) !== indices(wanted)) diffs.push("from");
  if (!diffs.length && JSON.stringify(shape(got)) !== JSON.stringify(shape(wanted)))
    diffs.push("fromNames");
  return [...new Set(diffs)];
}
for (const file of ["model", "repair"]) {
  const rows = (await Bun.file((process.argv[2] || "evidence") + "/" + file + ".jsonl").text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  a.equal(rows.length, 36);
  for (const style of styles) {
    const subset = rows.filter((r) => r.style === style);
    a.equal(new Set(subset.map((r) => r.name)).size, 12);
    let first = 0,
      final = 0,
      reference = 0,
      input = 0,
      output = 0;
    const failures = [];
    for (const r of subset) {
      a.equal(grade(r.ref, style, r.target), "pass");
      a.equal(r.tries.length, r.tries[0].result === "pass" ? 1 : 2);
      reference += r.tokens;
      for (const t of r.tries) {
        a.equal(grade(t.answer, style, r.target), t.result);
        input += t.usage.prompt_tokens;
        output += t.usage.completion_tokens;
        a.equal(t.usage.total_tokens, t.usage.prompt_tokens + t.usage.completion_tokens);
      }
      if (r.tries[0].result === "pass") first++;
      const last = r.tries.at(-1);
      const issues = classify(last.answer, style, r.target);
      a.equal(!issues.length, last.result === "pass");
      if (!issues.length) final++;
      else failures.push({ name: r.name, issues });
    }
    tables.push({
      file,
      style,
      reference,
      first,
      final,
      input,
      output,
      total: input + output,
      namingOnly: failures.filter((r) => r.issues.every((k) => k === "name" || k === "paramName"))
        .length,
      failures,
    });
  }
}
console.log(JSON.stringify(tables, null, 2));
