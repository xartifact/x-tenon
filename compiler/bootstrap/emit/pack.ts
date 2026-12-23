import { readFileSync } from "node:fs";
import { bundle } from "../links/pack";
export function pack(files: Buffer[]) {
  return Buffer.concat([Buffer.from("TNP1"), bundle(files).bytes]);
}
if (import.meta.main) {
  const files = Bun.argv.slice(2);
  if (!files.length) throw Error("supply Tenon source files");
  await Bun.write(Bun.stdout, pack(files.map((name) => readFileSync(name))));
}
