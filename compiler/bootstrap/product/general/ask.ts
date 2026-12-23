import { run } from "../increment/budget";
import { revision } from "../../../../architecture/program/frontend/tasks";
import { spec, root } from "../../../../architecture/program/conformance/tasks";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const grammar = readFileSync(join(root, "grammar.ebnf"), "utf8");
const body = await Bun.stdin.text();
const prompt = [spec, grammar, body].join("\n");
console.log(JSON.stringify({
  revision, hash: new Bun.CryptoHasher("sha256").update(prompt).digest("hex"),
  ...(await run(prompt, 24000, Bun.argv.includes("--wide") ? 4096 : 1024)),
}));
