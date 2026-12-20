import { revision, skillPath } from "../frontend/tasks";
import { root, spec } from "../conformance/tasks";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
export { revision, skillPath };
const grammar = readFileSync(resolve(root, "grammar.ebnf"), "utf8");
export const stream = `module stream
pub view struct Frame { meta: Bytes, body: Bytes }
pub enum Fault { Malformed, Offline }
pub fn decode(x: read Bytes, y: read Bytes, empty: Bool, failed: Bool) -> Result<Frame?, Fault> from (meta: x, body: y) {
 if failed { return err(Fault.Malformed) }
 if empty { return ok(none) }
 return ok(some(Frame(slice(x, 0, 2), slice(y, 1, 4))))
}`;
export const scale = `module scale
pub trait Ranked { rank: U64 }
pub struct Score { points: U64 }
impl Ranked for Score { rank = points }
fn advance(self: edit Score, delta: U64) { self.points = self.points + delta }
fn readRank<T: Ranked>(item: read T) -> U64 { return item.rank() }
pub fn encode(raw: U64) -> U64 {
 var s = Score(raw)
 edit s.advance(5)
 return readRank(s)
}`;
export const reader = `module reader
import stream
import scale
pub fn inspect(empty: Bool, failed: Bool) -> U64 {
 val data = "frame"
 val prefix = "xy"
 val r = stream.decode(prefix, data, empty, failed)
 match r {
  err(e) => { return 91 }
  ok(item) => {
   release(take prefix)
   if item == none { return 37 }
   val { body } = item
   val raw = byte(body, 1)
   release(take data)
   return scale.encode(raw)
  }
 }
}`;
const changed = stream
  .replace("body: y", "body: x | y")
  .replace("slice(y, 1, 4)", "slice(pick(useX, x, y), 0, 2)")
  .replace("failed: Bool", "failed: Bool, useX: Bool");
const evolved = reader
  .replace("failed: Bool", "failed: Bool, useX: Bool")
  .replace("empty, failed)", "empty, failed, useX)");
export const tasks = [
  {
    id: "compose",
    edit: ["reader", "scale"],
    goal: "Finish inspect. Use exactly one statement match over r. Only automatic cleanup on error returning 91. On ok release prefix first, then use an if guard to return 37 for absence. Destructure just body, read index 1 into raw, release data and return scale.encode(raw). Finish encode with one dot call to advance by 5 then return the result of readRank on the same score. Keep all supplied declarations.",
    files: {
      stream,
      reader: reader.slice(0, reader.indexOf(" match r")) + "}",
      scale: scale.slice(0, scale.indexOf(" edit s.advance")) + "}",
    },
  },
  {
    id: "widen",
    edit: ["reader"],
    goal: "The producer widened the body origins. Keep every existing statement and move ONLY the release of prefix within the ok arm. On absence both owners must be cleaned automatically. On presence release prefix immediately after the byte read and before releasing data. Keep all match behavior.",
    files: { stream: changed, scale, reader: evolved },
  },
  {
    id: "propagate",
    edit: ["consumer"],
    goal: "Implement fetch. Keep the call and its argument order. Propagate a failed decode unchanged. Immediately on success consume header, select body or backup on absence via lazy fallback, read its first byte into a scalar, consume backup then input, return success with the scalar. No new buffers.",
    files: {
      stream,
      consumer: `module consumer
import stream
pub fn fetch(empty: Bool, failed: Bool) -> Result<U64, Fault> {
 val input = "seed"
 val header = "xy"
 val backup = "Q"
 val item = stream.decode(header, input, empty, failed)
}`,
    },
  },
];
export function prompt(i: number, feedback = "") {
  const t = tasks[i];
  return [
    spec,
    grammar,
    "Use the draft and grammar above. No tools. Return ONLY one strict JSON object with complete updated source strings for exactly these keys: " +
      t.edit.join(", ") +
      ". Preserve module names, imports, function names, signatures and literals. No Markdown or commentary.",
    t.goal,
    JSON.stringify(t.files),
    feedback,
  ].join("\n");
}
