import { build } from "../views/model";
const files: Record<string, string> = {};
const paths = Bun.argv.slice(2);
for (const file of paths.length ? paths : ["projections/lib.tenon", "projections/app.tenon"])
  files[file] = await Bun.file(file).text();
const c = build(files, "paths");
if (!c.accepted) {
  console.error(JSON.stringify(c.error));
  process.exitCode = 1;
} else {
  const outputs = [true, false].map((flag) => String(c.invoke("app.run", [flag]).value));
  console.log(JSON.stringify({ outputs, summaries: c.summaries }, null, 2));
}
