import { parse, shape, styles, printFn, Fault } from "./parse";
import { check, preview } from "./check";
import { strict as assert } from "node:assert";
const reports = [];
const reference = await Bun.file("evidence/interface.json").json();
for (const style of styles) {
  const src = await Bun.file("examples/" + style + ".tenon").text();
  const fn = (name: string) => {
    const f = parse(src, style).find((d) => d.name === name)!;
    assert(f.kind === "fn");
    return printFn(f, style);
  };
  assert.deepEqual(JSON.parse(JSON.stringify(check(src, style))), reference);
  for (const d of parse(src, style))
    if (d.kind === "fn") {
      const text = printFn(d, style);
      assert.deepEqual(shape(parse(text, style)[0]), shape(d));
    }
  const other = style === "prefix" ? "user: read User" : "read user: User";
  const syntax = (s: string) => {
    const f = parse(s, "prefix")[0];
    assert(f.kind === "fn");
    return printFn(f, style);
  };
  const invalid =
    syntax("fn pair(edit a: Bytes, read b: Bytes)") +
    "\n" +
    syntax("fn use_pair(edit x: Bytes)") +
    " { pair(edit x, read x) }";
  const errors = [
    ["alias", invalid, "alias"],
    ["opaque-field", src.replace("{ user.id }", "{ user.no_such_field }"), "field"],
    [
      "view-owned",
      src.replace(fn("user_name"), fn("user_name").replace("read ", "take ")),
      "source",
    ],
    ["missing-move", src.replace(fn("enqueue"), fn("enqueue").replace("take ", "")), "need_mode"],
    ["wrong-return", src.replace("{ user.id }", "{ user }"), "not_owned"],
    [
      "mixed",
      src.replace(fn("user_id"), (style === "bare" ? "" : "fn ") + "user_id(" + other + ") -> U64"),
      "identifier",
    ],
    ["unknown", src.replace("id: U64", "id: Mystery"), "unknown_type"],
    [
      "missed-mode",
      src.replace(style === "prefix" ? "read user: User" : "user: read User", "user: User"),
      "need_mode",
    ],
    ["repeat-field", src.replace("name: String", "id: String"), "duplicate"],
    ["recursive", src.replace("name: String", "name: User?"), "recursive_layout"],
    [
      "missing-optional",
      src.replace("Result<User?, LookupError>", "Result<User, LookupError>"),
      "type",
    ],
    ["error-not-enum", src.replace("User?, LookupError", "User?, U64"), "error_type"],
    ["missing-result-arg", src.replace("User?, LookupError", "User?"), "arity"],
    ["edit-read", src.replace(fn("rename"), fn("rename").replace("edit ", "read ")), "not_edit"],
    ["copy-borrowed-field", src.replace("view String from user", "String"), "not_owned"],
    ["undeclared-source", src.replace("from user", "from missing"), "source"],
    ["wrong-origin", src.replace("from a | b", "from a { b }"), "origin"],
    ["duplicate-origin", src.replace("from a | b", "from a | a"), "duplicate_source"],
    ["read-temporary", src.replace("lookup(read db, id)", "lookup(take db, id)"), "argument_mode"],
    [
      "borrowed-name",
      src.replace(fn("rename"), fn("rename").replace("take ", "read ")),
      "not_owned",
    ],
    ["wrong-copy-bound", src.replace("T: Copy", "T: Clone"), "expected"],
    ["unknown-call", src.replace("lookup(read db, id)", "missing(read db, id)"), "callee"],
    ["field-type", src.replace("{ user.id }", "{ user.name }"), "not_owned"],
    ["malformed", src.replace("id: U64,", "id: U64"), "expected"],
    ["unmatched-body", src.trimEnd().slice(0, -1), "expected"],
  ];
  const failures = [];
  for (const [label, bad, want] of errors) {
    assert.notEqual(bad, src, label);
    try {
      check(bad, style);
      assert.fail("accepted " + style + " " + label);
    } catch (e) {
      if (!(e instanceof Fault)) throw e;
      assert.equal(e.code, want, style + " " + label + " " + e.message);
      failures.push({ label, ...e.report(bad) });
    }
  }

  const caller =
    syntax("fn use_both(read a: Bytes, read b: Bytes) -> view Bytes from a") +
    " { choose(read a, read b) }";
  const newSrc = src + "\n" + caller;
  const expanded = preview(newSrc.replace("from a | b", "from a"), newSrc, style);
  assert.deepEqual(expanded.recheck, ["use_both"]);
  assert.equal(expanded.diagnostic?.code, "origin");
  const changed = preview(
    src,
    src.replace("Result<User?, LookupError>", "Result<User, LookupError>"),
    style,
  );
  assert.deepEqual(changed.changed, ["lookup"]);
  assert.deepEqual(changed.recheck, ["find_user"]);
  assert(!changed.valid);
  const wider = preview(src.replace("from a | b", "from a"), src, style);
  assert.deepEqual(wider.changed, ["choose"]);
  const field = preview(src, src.replace("id: U64,", "id: U32,"), style);
  assert(field.recheck.includes("user_id") && !field.recheck.includes("checksum"));
  const same = preview(src, "// ignored\n" + src, style);
  assert.deepEqual(same.changed, []);
  reports.push({ style, failures, changed, wider, expanded, field, same });
}
console.log(JSON.stringify(reports, null, 2));
