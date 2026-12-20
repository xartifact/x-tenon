import { test, expect } from "bun:test";
import { cases } from "./cases";
import { apply, upgrade, initial } from "./loop";
import { verify } from "./score";
import { compile } from "../../check";
const [refactor, transfer, evolution, repair] = cases;
const moved = {
  ...transfer.files,
  desk: transfer.files.desk
    .replace("use audit.inspect", "use audit.inspect use audit.archive")
    .replace("doc: read", "doc: take")
    .replace("return doc.inspect(n)", "val k = doc.inspect(n) return take doc.archive(k)"),
  app: 'module app import desk pub fn submit(n: U64) -> U64 { val paper = "invoice" return desk.process(take paper, n) }',
};
const fixed = {
  ...repair.files,
  app: repair.files.app
    .replace("edit source", "edit dest")
    .replace("take source.archive(n)", "source.inspect(n)")
    .replace("source.inspect(saved)", "take source.archive(saved)"),
};
test("multi-file rename requires all clients, keeps the edit and preserves behavior", () => {
  const ok = Object.fromEntries(
    Object.entries(refactor.files).map(([k, v]) => [k, v.replaceAll("credit", "deposit")]),
  );
  expect(verify(refactor, ok)).toHaveLength(5);
  expect(() => verify(refactor, { ...ok, billing: refactor.files.billing })).toThrow();
  const bad = { ...ok, shop: ok.shop.replace("deposit(2)", "deposit(3)") };
  expect(compile(bad).accepted).toBe(true);
  expect(() => verify(refactor, bad)).toThrow();
});
test("dependency upgrade rejects former read. Rebinding to preview keeps the owner", () => {
  expect(verify(transfer, moved)).toHaveLength(5);
  const next = upgrade(moved);
  expect(initial(next)).toContain("receiver_mode");
  expect(
    verify(next, { ...next.files, desk: moved.desk.replaceAll("inspect", "preview") }),
  ).toHaveLength(5);
});
test("equal sums still require correct API order", () => {
  const app = evolution.files.app
    .replace("val item", "var item")
    .replace("item.rank(n)", "legacy.rank(read item, n)")
    .replace("item.record()", "edit item.record()")
    .replace("item.rank(base)", "fresh.rank(read item, base)");
  expect(verify(evolution, { ...evolution.files, app })).toHaveLength(5);
  const bad = app
    .replace("legacy.rank(read", "fresh.rank(read")
    .replace("fresh.rank(read item, base", "legacy.rank(read item, base");
  expect(() => verify(evolution, { ...evolution.files, app: bad })).toThrow();
});
test("compiler feedback exposes the next issue, and frozen modules cannot be patched", () => {
  expect(verify(repair, fixed)).toHaveLength(5);
  const r = apply(
    repair,
    repair.files,
    JSON.stringify({ app: repair.files.app.replace("edit source", "edit dest") }),
  );
  expect(r.feedback).toContain("ended");
  expect(apply(repair, repair.files, JSON.stringify(fixed)).files).toBe(repair.files);
  expect(apply(repair, r.files, JSON.stringify({ app: fixed.app })).feedback).toBe("");
});
