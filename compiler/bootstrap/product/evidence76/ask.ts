import { run } from "../increment/budget";
import { revision } from "../../../../architecture/program/frontend/tasks";
const prompt = await Bun.stdin.text();
console.log(JSON.stringify({revision,hash:new Bun.CryptoHasher("sha256").update(prompt).digest("hex"),
  ...(await run(prompt,24000,4096))}));
