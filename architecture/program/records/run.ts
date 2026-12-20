import { build } from "../views/model";
const files: Record<string, string> = {};
const paths = Bun.argv.slice(2);
for (const path of paths.length ? paths : ["records/lib.tenon", "records/app.tenon"])
  files[path] = await Bun.file(path).text();
const c = build(files, "fields");
if (!c.accepted) {
  console.error(JSON.stringify(c.error));
  process.exitCode = 1;
} else {
  const { value, stats } = c.invoke("app.run");
  console.log(JSON.stringify({ result: String(value), stats, summaries: c.summaries }, null, 2));
}
