import { test, expect } from "bun:test";
import { run } from "./run";
import { compile } from "./check";
import { reviewFailures } from "./review";

const services = await Bun.file("examples/services.tenon").text();
const startup = await Bun.file("examples/startup.tenon").text();
const base = { services, startup };
function call(name: string, id: number, files = base) {
  const type = name === "detailed" ? "StartupError" : "AppError";
  const probe = "\nfn probe() -> Result<U64, " + type + "> { return " + name + "(" + id + ") }";
  const r = run({ ...files, startup: files.startup + probe }, "startup.probe");
  if (!r.ok || !("value" in r)) throw Error(JSON.stringify(r));
  return r;
}
test("success plus all six leaf errors preserve origin or follow an explicit projection", () => {
  const leaf = [
    "",
    "ConfigError.Missing",
    "ConfigError.Invalid",
    "DatabaseError.Offline",
    "DatabaseError.Timeout",
    "NetworkError.Unreachable",
    "NetworkError.Timeout",
  ];
  const api = [
    "",
    "Configuration",
    "Configuration",
    "Storage",
    "Storage",
    "Connection",
    "Connection",
  ];
  for (const [id, source] of leaf.entries()) {
    const direct = call("detailed", id),
      publicCall = call("initialize", id),
      manual = call("manual", id);
    const success = { tag: "ok", value: "60" };
    expect(direct.value).toEqual(id ? { tag: "err", value: source } : success);
    expect(publicCall.value).toEqual(id ? { tag: "err", value: "AppError." + api[id] } : success);
    expect(publicCall.value).toEqual(manual.value);
    if (id)
      expect(publicCall.conversions).toMatchObject([{ source, target: "AppError." + api[id] }]);
    for (const r of [direct, publicCall, manual])
      expect(r.events.filter((e) => e.action === "drop").map((e) => e.id)).toEqual([1]);
  }
});
test("local source handler wins over outbound conversion; plain Result values stay unchanged", () => {
  const src =
    startup +
    `
 fn probe() -> Result<U64, AppError> {
    val code = try { services.database(4)? } catch (e: DatabaseError) { 7 }
    return ok(code)
 }
 `;
  expect(run({ startup: src, services }, "startup.probe")).toMatchObject({
    ok: true,
    value: { tag: "ok", value: "7" },
  });
  expect(
    compile({
      services,
      startup: startup + " fn f() -> Result<U64, AppError> {return services.database(4)}",
    }),
  ).toMatchObject({ accepted: false, error: { code: "type" } });
});
test("missing coverage, duplicate rules, foreign targets and implicit chains are refused", () => {
  const fail = (src: string, code: string) =>
    expect(compile({ services, startup: src })).toMatchObject({ accepted: false, error: { code } });
  fail(startup.replace(", Invalid => Configuration", ""), "incomplete_map");
  fail(startup.replace("Invalid =>", "Missing =>"), "map_case");
  fail(startup.replace("Missing => Configuration", "Missing => Unknown"), "map_target");
  fail(startup + " map DatabaseError -> AppError {}", "ambiguous_map");
  fail(startup + " map DatabaseError -> NetworkError {}", "foreign_target");
  fail(
    startup.replace("DatabaseError | NetworkError", "DatabaseError | DatabaseError"),
    "error_members",
  );
  fail(startup + " pub errors Cycle = ConfigError | Cycle", "error_source");
  fail(
    startup +
      `
 pub enum PublicError { Generic }
 map AppError -> PublicError { Configuration => Generic, Storage => Generic, Connection => Generic }
 fn f() -> Result<U64, PublicError> { return ok(services.config(1)?) }
 `,
    "propagation",
  );
});
test("evolution requires a new mapping but keeps the published enum stable", () => {
  const expanded = services
    .replace("Offline, Timeout", "Offline, Timeout, Busy")
    .replace("if mode == 3", "if mode == 7 { return err(DatabaseError.Busy) } if mode == 3");
  expect(reviewFailures(base, { startup, services: expanded })).toMatchObject({
    valid: false,
    snapshot: "after",
    error: { code: "incomplete_map", message: "DatabaseError missing Busy" },
  });
  const next = {
    services: expanded,
    startup: startup.replace("Offline => Storage", "Busy => Storage, Offline => Storage"),
  };
  const diff = reviewFailures(base, next);
  expect(diff.valid).toBe(true);
  expect(
    diff.changes
      ?.filter((c) => c.kind === "contract")
      .map((c) => c.fn)
      .sort(),
  ).toEqual(["services.database", "startup.detail", "startup.detailed"]);
  expect(diff.changes).toContainEqual(
    expect.objectContaining({
      kind: "conversion",
      fn: "startup.initialize",
      cases: [{ source: "DatabaseError.Busy", before: null, after: "AppError.Storage" }],
    }),
  );
  expect(call("initialize", 7, next).value).toEqual({ tag: "err", value: "AppError.Storage" });
  expect(call("detailed", 7, next).value).toEqual({ tag: "err", value: "DatabaseError.Busy" });
});
test("review detects remapping despite unchanged signatures and ignores rule order", () => {
  const change = (text: string) => reviewFailures(base, { services, startup: text }).changes;
  expect(
    change(
      startup.replace(
        "Offline => Storage, Timeout => Storage",
        "Timeout => Storage, Offline => Storage",
      ),
    ),
  ).toEqual([]);
  expect(change(startup.replace("Timeout => Storage", "Timeout => Connection"))).toEqual([
    {
      kind: "conversion",
      fn: "startup.initialize",
      rule: "DatabaseError:AppError",
      cases: [
        {
          source: "DatabaseError.Timeout",
          before: "AppError.Storage",
          after: "AppError.Connection",
        },
      ],
    },
  ]);
});
test("cross-module consumer needs no rule or source errors for the public contract", () => {
  const client =
    "module client import startup fn main() -> Result<U64, AppError> {return ok(startup.initialize(6)?)}";
  expect(run({ ...base, client }, "client.main")).toMatchObject({
    value: { tag: "err", value: "AppError.Connection" },
  });
});

test("one cross-module projection from a composed source is exhaustive in either load order", async () => {
  const facade = await Bun.file("examples/facade.tenon").text();
  for (const files of [
    { facade, ...base },
    { ...base, facade },
  ]) {
    expect(run(files, "facade.main")).toMatchObject({
      value: { tag: "err", value: "PublicError.Connection" },
    });
    expect(
      run({ ...files, facade: facade.replace("start(6)", "start(4)") }, "facade.main"),
    ).toMatchObject({ value: { tag: "err", value: "PublicError.Storage" } });
  }
  expect(
    compile({ ...base, facade: facade.replace("DatabaseError.Timeout => Storage,", "") }),
  ).toMatchObject({
    accepted: false,
    error: { code: "incomplete_map", message: "StartupError missing DatabaseError.Timeout" },
  });
});

test("a concrete catch-all Error loses distinctions, and enum eligibility is structural", () => {
  const src =
    startup +
    `
 pub enum Error { Failed }
 map DatabaseError -> Error { Offline => Failed, Timeout => Failed }
 map NetworkError -> Error { Unreachable => Failed, Timeout => Failed }
 fn db() -> Result<U64, Error> { return ok(services.database(4)?) }
 fn net() -> Result<U64, Error> { return ok(services.network(6)?) }`;
  const values = ["db", "net"].map((fn) => run({ services, startup: src }, "startup." + fn));
  expect(values[0].value).toEqual({ tag: "err", value: "Error.Failed" });
  expect(values[1].value).toEqual(values[0].value);
  expect(values[0].conversions?.[0].source).not.toEqual(values[1].conversions?.[0].source);
  const ordinary =
    "module ordinary pub enum Color { Red } fn main() -> Result<U64, Color> { return err(Color.Red) }";
  expect(run({ ordinary }, "ordinary.main")).toMatchObject({
    ok: true,
    value: { tag: "err", value: "Color.Red" },
  });
});
