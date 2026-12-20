import { build } from "./model";
import { strict as assert } from "node:assert";
const paths = Bun.argv.slice(2);
const files: Record<string, string> = {};
for (const file of paths.length ? paths : ["views/app.tenon", "views/sections.tenon"])
  files[file] = await Bun.file(file).text();
const c = build(files);
if (!c.accepted) {
  console.log(JSON.stringify(c));
  process.exitCode = 1;
} else if (paths.length) console.log(JSON.stringify(c.summaries, null, 2));
else {
  const sizes = [5, 4096, 1048576, 16777216].map((length) => {
    const owner = new Uint8Array(length + 9).subarray(7, length + 7);
    const { value, stats } = c.invoke("sections.window", [
      owner,
      new Uint8Array(1),
      BigInt(length),
    ]);
    assert(typeof value === "object" && value.shares(owner, 2) && value.length === length - 2);
    assert.equal(stats.owners, 0);
    assert.equal(stats.slices, 2);
    return { length, viewLength: value.length, offset: 2, sameBuffer: true, ...stats };
  });
  console.log(
    JSON.stringify(
      { summaries: c.summaries, sizes, result: String(c.invoke("app.main").value) },
      null,
      2,
    ),
  );
}
