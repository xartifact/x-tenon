export const rules = `Tenon experimental control-flow IR patch task. Use only these rules, no tools. Return only a JSON object mapping every block name to its ordered array of instruction IDs (strings). No markdown. Do not add, duplicate, rename or delete instructions or change edges. First block is entry. A block runs in order then selects one successor; every edge is possible, loops may repeat arbitrarily. ok and err are exits cleaning all still-owned buffers in reverse acquisition order. Initially own mutable buffers a then b, each 8 bytes.
read/edit a lo hi creates a named view (its ID) over [lo,hi). use V reads V's first byte, bump V increments the first byte via edit. write a edits the whole owner. take a consumes it permanently. Never access an ended owner. A view must be created on every path to its uses. From creation through its last reachable use including across backedges, forbid take or write of its owner and overlapping views if either is edit. Disjoint views allowed. Recreating a view each iteration ends the old instance before the new one. Instruction IDs in ops define their exact meaning. Keep instructions in their original block unless explicitly allowed. Respect all extra constraints.`;
export const tasks = [
  {
    id: "fork",
    ops: {
      v: "read a 0 4",
      w: "read b 0 4",
      t: "take a",
      u: "use v",
      x: "write a",
      y: "use w",
      z: "take b",
    },
    blocks: { start: ["v", "w"], fail: ["t", "y"], pass: ["u", "x"], join: ["z", "y2"] },
    extra: { y2: "use w" },
    edges: { start: ["fail", "pass"], fail: ["err"], pass: ["join"], join: ["ok"] },
    goal: "Upstream now requires u on BOTH paths before a is modified or consumed. Only u may change blocks. Keep v before w and y before t. Keep y2 on success.",
  },
  {
    id: "cycle",
    ops: {
      p: "read a 1 6",
      q: "read b 0 2",
      u: "use p",
      v: "use q",
      x: "write a",
      t: "take b",
      s: "take a",
    },
    blocks: { start: ["p", "q"], body: ["u", "v", "x", "t"], finish: ["s"] },
    edges: { start: ["body"], body: ["body", "finish"], finish: ["ok"] },
    goal: "Repair for unbounded repeats. Each body iteration must freshly borrow a, read it then write it. q is invariant and must stay in start. Move only p and t across blocks. Preserve u before v before x, and consume b before a.",
  },
  {
    id: "split",
    ops: {
      l: "edit a 0 4",
      r: "edit a 4 8",
      m: "read a 3 5",
      x: "bump l",
      y: "bump r",
      u: "use m",
      t: "take a",
      w: "write b",
    },
    blocks: { start: ["l", "m", "r", "x", "y"], done: ["t", "u"], fail: ["w"] },
    edges: { start: ["done", "fail"], done: ["ok"], fail: ["err"] },
    goal: "Read m on success only, after both edits. Only m can move across blocks. Keep l then r both open before x then y, in that order. The failure path must rely on automatic cleanup of both owners.",
  },
].map(({ extra, ops, ...t }) => ({ ...t, ops: { ...ops, ...extra } as Record<string, string> }));
export const prompt = (i: number) => rules + "\n" + JSON.stringify(tasks[i]);
