import { expect, test } from "bun:test";
import { compile } from "../check";
import { execute, type Finalize } from "../run";

const failure = await Bun.file("examples/failure.ten").text();
const payload = await Bun.file("examples/payload.ten").text();
const catalog = await Bun.file("examples/catalog.ten").text();
const cleanup = await Bun.file("examples/cleanup.ten").text();
function probe(files: Record<string, string>, entry: string, hook: Finalize) {
  const built = compile(files);
  if (!built.accepted) throw Error(JSON.stringify(built.error));
  const calls: number[] = [];
  const r = execute(built, files, entry, [], 100000, true, (id) => {
    calls.push(id);
    return hook(id);
  });
  const drops = r.events?.filter((e) => e.action === "drop").map((e) => e.id);
  expect(calls).toEqual(drops);
  expect(new Set(calls).size).toBe(calls.length);
  return { r, calls };
}
test("propagation keeps its typed failure across every combination of failing drops", () => {
  const files = { catalog, cleanup };
  const baseline = probe(files, "cleanup.failure", () => "ok");
  expect(baseline.calls).toEqual([2, 1]);
  expect(baseline.r).toMatchObject({ ok: true, outcome: "failure" });
  expect(baseline.r.cleanup).toBeUndefined();
  for (let mask = 1; mask < 4; mask++) {
    const fails = (id: number) => mask & (1 << (id - 1));
    const { r, calls } = probe(files, "cleanup.failure", (id) =>
      fails(id) ? "failed" : "ok",
    );
    expect(calls).toEqual([2, 1]);
    expect(r.value).toEqual(baseline.r.value);
    expect(r.events).toEqual(baseline.r.events);
    expect(r.cleanup).toEqual({
      secondary: [2, 1]
        .filter(fails)
        .map((id) => ({ id, code: "cleanup_failed" })),
      omitted: 0,
    });
  }
});
test("success cannot hide failed cleanup, even when an earlier release throws", () => {
  const { r, calls } = probe({ failure }, "failure.main", (id) => {
    if (id === 2) throw Error("PRIVATE");
    return "failed";
  });
  expect(calls).toEqual([2, 1]);
  expect(r).toMatchObject({
    ok: false,
    phase: "cleanup",
    error: { code: "cleanup_threw", id: 2 },
    cleanup: { secondary: [{ id: 1, code: "cleanup_failed" }], omitted: 0 },
  });
  expect(JSON.stringify(r)).not.toContain("PRIVATE");
  expect(r.value).toBeUndefined();
});
test("panic stays primary across pending argument and outer scope", () => {
  const { r, calls } = probe({ failure }, "failure.broken", () => "failed");
  expect(calls).toEqual([2, 1]);
  expect(r).toMatchObject({
    ok: false,
    phase: "run",
    error: { code: "panic" },
    cleanup: {
      secondary: [
        { id: 2, code: "cleanup_failed" },
        { id: 1, code: "cleanup_failed" },
      ],
      omitted: 0,
    },
  });
});
test("typed payload keeps its redacted diagnostic when disposal fails", () => {
  for (const entry of ["payload.main", "payload.direct"]) {
    const before = probe({ payload }, entry, () => "ok");
    const { r, calls } = probe({ payload }, entry, () => "failed");
    expect(calls).toEqual([1]);
    expect(r.diagnostic).toEqual(before.r.diagnostic);
    expect(r.diagnostic?.code).toBe("CFG001");
    expect(r.value).toEqual(before.r.value);
    expect(r.cleanup?.secondary).toEqual([{ code: "cleanup_failed", id: 1 }]);
    expect(JSON.stringify(r)).not.toContain("PRIVATE_PATH");
  }
});
test("bounded diagnostics never stop disposal", () => {
  const m =
    'module m fn readIt(x:read String){} fn main(){var i=0 while i<9 {val s="a" readIt(read s) i=i+1}}';
  const { r, calls } = probe({ m }, "m.main", () => "failed");
  expect(calls).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(r.error).toEqual({ id: 1, code: "cleanup_failed" });
  expect(r.cleanup?.secondary.map((x) => x.id)).toEqual([2, 3, 4]);
  expect(r.cleanup?.omitted).toBe(5);
});
