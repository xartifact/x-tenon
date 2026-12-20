import { parse, printFn, styles } from "./parse";
const src = await Bun.file("examples/prefix.tenon").text();
const ds = parse(src, "prefix");
for (const style of styles.slice(1)) {
  let next = src;
  for (const f of ds)
    if (f.kind === "fn") next = next.replace(printFn(f, "prefix"), printFn(f, style));
  await Bun.write("examples/" + style + ".tenon", next);
}
