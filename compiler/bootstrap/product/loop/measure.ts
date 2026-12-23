import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  readdirSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "inc-"));
const cli = resolve(Bun.argv[2]);
const files =
  "header names tree expr exports blocks bindings links scalars emit"
    .split(" ")
    .map((x) => resolve("bootstrap", x, x + ".ten"));
const lexer = readFileSync("bootstrap/lexer.ten", "utf8");
const run = (mode: string) => {
  const t = performance.now();
  const r = Bun.spawnSync(
    [
      cli,
      "emit",
      "lexer",
      ...files,
      "--entry",
      "emit.start",
      "-o",
      mode + ".c",
    ],
    {
      cwd: dir,
      env: {
        PATH: "",
        TENON_TRACE: "1",
        TENON_INCREMENTAL: mode === "units" ? "1" : "0",
        TENON_CACHE: mode === "full" ? "" : join(dir, mode),
      },
    },
  );
  const elapsed = performance.now() - t;
  assert.equal(r.exitCode, 0, r.stderr.toString());
  const trace = r.stderr.toString();
  if (mode !== "full") assert.match(trace, /emit miss/);
  return { ms: +elapsed.toFixed(3), trace };
};
try {
  for (const mode of ["units", "stage"])
    mkdirSync(join(dir, mode), { mode: 0o700 });
  const rows = [];
  const modes = ["units", "stage", "full"];
  for (let i = 0; i < 16; i++) {
    writeFileSync(
      join(dir, "lexer"),
      lexer.replace("b < 194", "b < " + (194 + i)),
    );
    const row: any = {};
    for (const m of modes) {
      const { ms, trace } = run(m);
      row[m] = ms;
      if (m === "units") row.reuse = trace.match(/functions (\d+\/\d+)/)?.[1];
    }
    assert.equal(row.reuse, i ? "165/166" : "0/166");
    for (const m of modes.slice(0, 2))
      assert.deepEqual(
        readFileSync(join(dir, m + ".c")),
        readFileSync(join(dir, "full.c")),
      );
    if (i) rows.push(row);
    modes.push(modes.shift()!);
  }
  const journal = readdirSync(join(dir, "units")).find((f) =>
    f.startsWith("units-"),
  )!;
  console.log(
    JSON.stringify(
      {
        journal: statSync(join(dir, "units", journal)).size,
        medianMs: Object.fromEntries(
          modes.map((m) => [m, rows.map((r) => r[m]).sort((a, b) => a - b)[7]]),
        ),
        rows,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
