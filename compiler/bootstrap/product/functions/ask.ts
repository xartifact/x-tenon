import { openTrial } from "../cross/model";
import { join } from "node:path";
const { request } = openTrial(join(import.meta.dir, "small.jsonl"));
const result = await request(Bun.argv[2], await Bun.stdin.text(), false);
console.log(JSON.stringify(result));
