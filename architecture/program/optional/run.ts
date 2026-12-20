import { build } from "../views/model";
import { bad } from "./types";
const paths = Bun.argv.slice(2);
const files: Record<string, string> = {};
for (const path of paths.length ? paths : ["optional/lib.tenon", "optional/app.tenon"])
  files[path] = await Bun.file(path).text();
const c = build(files, "optional");
if (!c.accepted) {
  console.error(JSON.stringify(c.error));
  process.exitCode = 1;
} else
  for (const missing of [false, true])
    for (const broken of [false, true]) {
      const { value, stats } = c.invoke("app.run", [missing, broken]);
      console.log(
        JSON.stringify({
          missing,
          broken,
          result: value === bad ? "err(Issue.Bad)" : "ok(" + String(value) + ")",
          stats,
        }),
      );
    }
