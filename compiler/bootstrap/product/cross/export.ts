import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { records } from "./model";
import { original } from "../behavior/probes";
import { apply, exact, parse, pack } from "./fixtures";
// Only export the two independently audited, approved first-round changes.
const output = Bun.argv[2];
writeFileSync(join(output, "original.pack"), pack(original), { flag: "wx" });
for (const t of [0, 1]) {
  const id = "query/" + t + "/1/";
  const src = apply(parse(records.find((r) => r.id === id + "dev").answer)!);
  assert.ok(exact(t, src));
  assert.equal(
    records.find((r) => r.id === id + "Small").answer.trim(),
    "APPROVE",
  );
  writeFileSync(join(output, t + ".pack"), pack(src), { flag: "wx" });
}
