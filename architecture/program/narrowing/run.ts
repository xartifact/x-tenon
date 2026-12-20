import { compile } from "./model";
const app = await Bun.file(Bun.argv[2] ?? "narrowing/app.tenon").text();
const lib = await Bun.file(Bun.argv[3] ?? "narrowing/lib.tenon").text();
const c = compile({ app, lib });
if (!c.accepted) {
  console.error(JSON.stringify(c.error));
  process.exitCode = 1;
} else
  for (const missing of [false, true])
    for (const broken of [false, true]) {
      const r = c.invoke(missing, broken);
      console.log(JSON.stringify({ missing, broken, ...r, value: String(r.value) }));
    }
