import { Lab, entry, original, names, files, tasks, mutate } from "./probes";
import assert from "node:assert/strict";
const lab = new Lab();
const args = ["--format", "agent", "--suggest"];
try {
  lab.put(original);
  const baseline = lab.emit();
  assert.ok(baseline);
  const refs = [
    lab.observe("expr"),
    lab.observe("exports"),
    lab.observe("bindings"),
  ];
  for (const [t, test] of tasks.entries()) {
    const src = mutate(t);
    lab.put(src);
    const r = lab.compile("check", ...args);
    assert.equal(r.exitCode, test.code);
    const { snapshot, suggestions } = JSON.parse(r.stdout.toString());
    assert.equal(suggestions.length, 1);
    const patch = suggestions[0],
      i = names.indexOf(test.name);
    assert.equal(patch.file, files[i]);
    const before = Buffer.from(src[i]);
    assert.equal(
      before.subarray(patch.start, patch.end).toString(),
      patch.expected,
    );
    assert.equal(patch.verified.cSha256, baseline);
    src[i] = Buffer.concat([
      before.subarray(0, patch.start),
      Buffer.from(patch.replacement),
      before.subarray(patch.end),
    ]).toString();
    assert.deepEqual(src, original);
    lab.put(src);
    const stale = lab.compile("check", ...args, "--expect-snapshot", snapshot);
    assert.equal(stale.exitCode, 22);
    assert.deepEqual(JSON.parse(stale.stdout.toString()).suggestions, []);
    assert.equal(lab.emit(), baseline);
    assert.deepEqual(lab.observe(entry(t)), refs[Math.max(0, t - 1)]);
    console.log(
      test.name,
      test.code,
      JSON.stringify(patch.replacement),
      "10/10",
    );
  }
  const local = (body: string, functions = "", code = 4) => {
    const program =
      "module demo " + functions + " pub fn start()->U64{" + body + "}";
    lab.put([program]);
    const r = lab.run(
      lab.cli,
      "check",
      files[0],
      "--entry",
      "demo.start",
      ...args,
    );
    assert.equal(r.exitCode, code, r.stdout.toString());
    return JSON.parse(r.stdout.toString()).suggestions;
  };
  for (const miss of ["totl", "totall", "ttoal", "totxl"]) {
    const choices = local("val total=2 return " + miss);
    assert.equal(choices.length, 1);
    assert.equal(choices[0].replacement, "total");
  }
  assert.deepEqual(local("val cats=1 val cuts=2 return cots"), []);
  assert.deepEqual(
    local(
      "return cots()",
      "fn cuts()->U64{return 1} fn cats()->U64{return 2}",
      7,
    ),
    [],
  );
  assert.deepEqual(local("val total=1 val value=totl return true"), []);
  assert.deepEqual(local("val total=1 return to"), []);
  assert.deepEqual(
    local(
      "val total=1 return totl // " +
        Array.from("abcdefghijklm", (x) => "tot" + x).join(" ") +
        "\n",
    ),
    [],
  );
  console.log(
    "insert delete transpose replace, ambiguous binding/function, partial fix, short name and limit passed",
  );
} finally {
  lab.close();
}
