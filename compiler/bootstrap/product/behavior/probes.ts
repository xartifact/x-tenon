import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
export const names =
  "lexer header names tree expr exports blocks bindings links scalars emit".split(
    " ",
  );
export const files = names.map((n) => n + ".tenon");
export const original = names.map((n) =>
  readFileSync(
    "bootstrap/" + (n === "lexer" ? n : n + "/" + n) + ".ten",
    "utf8",
  ),
);
export const hash = (s: string | Buffer) =>
  new Bun.CryptoHasher("sha256").update(s).digest("hex");
export const tasks = [
  { name: "tree", from: "var n = value", to: "val n = value", code: 14 },
  {
    name: "expr",
    from: "tree.put(edit out, cursor + 2, start)",
    to: "tree.put(out, cursor + 2, start)",
    code: 18,
  },
  {
    name: "exports",
    from: "header.next(src, name)",
    to: "header.nexx(src, name)",
    code: 7,
  },
  {
    name: "bindings",
    from: "tree.get(table, i)",
    to: "tree.get(tabel, i)",
    code: 4,
  },
];
export function mutate(t: number, to = tasks[t].to) {
  const { name, from } = tasks[t],
    i = names.indexOf(name),
    src = original.slice();
  assert.ok(src[i].includes(from));
  src[i] = src[i].replace(from, to);
  return src;
}
const inputs = {
  exports: ["", " ", "  ", "\t", "\n", " //note\n"]
    .map((gap) => "module lib pub fn g" + gap + "(self: edit Bytes) {}")
    .concat([
      "module lib fn g(self: edit Bytes) {}",
      "module lib pub fn g() {}",
      "module lib pub fn g() {} pub fn g() {}",
      "module lib pub fn (",
    ]),
  expr: [
    "1",
    "1 + 2",
    "a - 1",
    "a==b",
    "a!=b",
    "f(1,2)",
    "f(edit data)",
    "1+",
    "a" + " ".repeat(260) + "+ 2",
    "a" + " ".repeat(512) + "+ b",
  ],
  bindings: [
    "return x",
    "val x=1 return x",
    "val x=1 val y=x return y",
    "val x=1 val x=2 return x",
    "val x=1 return y",
    "var y=1 y=2 return y",
    "return 1+",
    "val i=0 if true {return i} return 0",
    "val a=1 val b=2 return a",
    "val y=0" + " ".repeat(300) + "return y",
  ].map((body) => "module lib fn f()->U64{" + body + "}"),
};
type Entry = keyof typeof inputs;
export class Lab {
  dir = mkdtempSync(join(tmpdir(), "tenon-behavior-"));
  cli = resolve(Bun.argv[2]);
  run(...args: string[]) {
    const r = Bun.spawnSync(args, {
      cwd: this.dir,
      env: { PATH: "" },
      timeout: 10000,
    });
    assert.ok(!r.signalCode && r.exitCode >= 0);
    return r;
  }
  put(src: string[]) {
    src.forEach((s, i) => writeFileSync(join(this.dir, files[i]), s));
  }
  compile(mode: string, ...args: string[]) {
    return this.run(this.cli, mode, ...files, "--entry", "emit.start", ...args);
  }
  emit() {
    const r = this.compile("emit", "-o", "full.c");
    return r.exitCode === 0
      ? hash(readFileSync(join(this.dir, "full.c")))
      : null;
  }
  // Trusted fixtures only. The CLI itself never executes a proposed edit.
  observe(entry: Entry) {
    const build = this.run(
      this.cli,
      "build",
      ...files,
      "--entry",
      entry + ".start",
      "-o",
      "probe",
    );
    assert.equal(build.exitCode, 0, build.stderr.toString());
    return inputs[entry].map((s) => {
      writeFileSync(join(this.dir, "input"), s);
      const r = this.run(
        join(this.dir, "probe"),
        "input",
        ...(entry === "expr" ? ["0"] : []),
      );
      return JSON.stringify([
        r.exitCode,
        r.stdout.toString("base64"),
        r.stderr.toString("base64"),
      ]);
    });
  }
  close() {
    rmSync(this.dir, { recursive: true, force: true });
  }
}
export function entry(t: number): Entry {
  return t < 2 ? "expr" : t === 2 ? "exports" : "bindings";
}
export const alternate = () => mutate(2, "header.wordEnd(src, name)");
if (import.meta.main) {
  const lab = new Lab();
  try {
    lab.put(original);
    const baseline = lab.emit();
    assert.ok(baseline);
    const refs = {
      expr: lab.observe("expr"),
      exports: lab.observe("exports"),
      bindings: lab.observe("bindings"),
    };
    for (const [name, rows] of Object.entries(refs)) {
      assert.ok(rows.some((x) => JSON.parse(x)[0] === 0 && JSON.parse(x)[1]));
      assert.ok(rows.some((x) => JSON.parse(x)[0] !== 0));
      console.log(name, rows.length, hash(JSON.stringify(rows)));
    }
    for (const [t, test] of tasks.entries()) {
      const broken = mutate(t);
      lab.put(broken);
      assert.equal(lab.compile("check").exitCode, test.code);
      const i = names.indexOf(test.name);
      broken[i] = broken[i].replace(test.to, test.from);
      lab.put(broken);
      assert.equal(lab.emit(), baseline);
      assert.deepEqual(lab.observe(entry(t)), refs[entry(t)]);
      console.log(test.name, "restored", refs[entry(t)].length);
    }
    for (const [t, wrong] of [
      [0, "var n = 0"],
      [1, "tree.put(edit out, cursor + 2, end)"],
      [3, "tree.get(table, 0)"],
    ] as const) {
      lab.put(mutate(t, wrong));
      assert.ok(lab.emit());
      const key = entry(t);
      const mismatches = lab
        .observe(key)
        .filter((s, i) => s !== refs[key][i]).length;
      assert.ok(mismatches > 0);
      console.log(tasks[t].name, "negative control", mismatches);
    }
    lab.put(mutate(0, "var n  = value"));
    assert.notEqual(lab.emit(), baseline);
    assert.deepEqual(lab.observe("expr"), refs.expr);
    lab.put(alternate());
    const alt = lab.emit();
    assert.ok(alt && alt !== baseline);
    const actual = lab.observe("exports");
    const failures = actual.flatMap((x, i) =>
      x === refs.exports[i] ? [] : [i],
    );
    assert.ok(failures.includes(1) && !failures.includes(0));
    console.log("wordEnd mismatches", failures.join(","));
  } finally {
    lab.close();
  }
}
