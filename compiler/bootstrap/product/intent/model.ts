import { join } from "node:path";
import { openTrial } from "../cross/model";
export { pool } from "../cross/model";
export const bound = Bun.argv.includes("--bound");
export const { records, request } = openTrial(
  join(import.meta.dir, bound ? "bound.jsonl" : "raw.jsonl"),
);
