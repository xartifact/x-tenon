import { run } from "./run";
import { compile } from "./check";
import assert from "node:assert/strict";

const services = await Bun.file("examples/services.ten").text();
const original = await Bun.file("examples/startup.ten").text();
const tokens = (s: string) =>
  s.match(/\/\/[^\n]*|->|==|=>|[A-Za-z_]\w*|\d+|"[^"\n]*"|\S/g)?.filter((t) => !t.startsWith("//"))
    .length ?? 0;
const rows = [];
for (const name of ["manual", "adapters", "initialize", "detailed"]) {
  const signature = name === "detailed" ? "pub errors " : "pub enum ";
  let header = original
    .split("\n")
    .filter(
      (line) =>
        line.startsWith(signature) ||
        line.startsWith("fn keep") ||
        (name === "initialize" && line.startsWith("map ")),
    )
    .join("\n");
  const source = name === "adapters" ? "initialize" : name;
  const start = original.indexOf("fn " + source + "(");
  assert(start > 0);
  let body = original
    .slice(start, original.indexOf("\n}", start) + 2)
    .replace("fn " + source + "(", "pub fn probe(");
  if (name === "adapters") {
    for (const [fn, err, value] of [
      ["config", "ConfigError", "Configuration"],
      ["database", "DatabaseError", "Storage"],
      ["network", "NetworkError", "Connection"],
    ]) {
      header +=
        "\nfn " +
        fn +
        "(m: U64) -> Result<U64, AppError> {return try {ok(services." +
        fn +
        "(m)?)} catch(e: " +
        err +
        ") {err(AppError." +
        value +
        ")}}";
    }
    body = body.replaceAll("services.", "");
  }
  const counts = [];
  for (const n of [1, 3, 10]) {
    const methods = Array.from({ length: n }, (_, i) =>
      body.replace("fn probe(", "fn probe" + i + "("),
    ).join("\n");
    const program = header + "\n" + methods;
    const r = compile({ services, startup: "module startup import services\n" + program });
    assert(r.accepted);
    if (n === 1)
      for (let id = 0; id <= 6; id++) {
        const resultType = name === "detailed" ? "StartupError" : "AppError";
        const entry =
          "\nfn costprobe() -> Result<U64, " + resultType + "> { return probe0(" + id + ") }";
        const a = run(
          { services, startup: "module startup import services\n" + program + entry },
          "startup.costprobe",
        );
        const b = run(
          {
            services,
            startup:
              original + entry.replace("probe0", name === "detailed" ? "detailed" : "manual"),
          },
          "startup.costprobe",
        );
        assert(a.ok && b.ok);
        assert.deepEqual(a.value, b.value);
      }
    counts.push(tokens(program));
  }
  rows.push({
    name,
    declarations: tokens(header),
    perFunction: tokens(body),
    one: counts[0],
    three: counts[1],
    ten: counts[2],
  });
}
console.log(JSON.stringify(rows, null, 2));
