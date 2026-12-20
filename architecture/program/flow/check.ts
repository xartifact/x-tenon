// Experimental CFG, with one static definition per instruction and two root owners.
export type Graph = {
  ops: Record<string, string>;
  blocks: Record<string, string[]>;
  edges: Record<string, string[]>;
};
type Inst = { id: string; block: string; kind: string; arg: string; lo: number; hi: number };
const roots = ["a", "b"];
const exits = ["ok", "err"];
const isView = (n: Inst) => n.kind === "edit" || n.kind === "read";
const isUse = (n: Inst) => n.kind === "use" || n.kind === "bump";
const sharedRoot = (x: string, y: string) => x.split("|").some((r) => y.split("|").includes(r));
function requireIR(condition: unknown, description: string): asserts condition {
  if (!condition) throw Error("invalid IR: " + description);
}
function graph(g: Graph) {
  const blocks = Object.keys(g.blocks),
    nodes = new Map<string, Inst>(),
    next = new Map<string, string[]>();
  requireIR(blocks.length && Object.keys(g.edges).length === blocks.length, "edges");
  for (const b of blocks) {
    const ids = g.blocks[b],
      succ = g.edges[b];
    requireIR(
      !exits.includes(b) && Array.isArray(ids) && ids.length && Array.isArray(succ) && succ.length,
      "block " + b,
    );
    for (const [i, id] of ids.entries()) {
      requireIR(
        Object.hasOwn(g.ops, id) && !nodes.has(id) && !exits.includes(id),
        "instruction " + id,
      );
      const [kind, arg, x, y, ...more] = g.ops[id].split(" ");
      const n = { id, block: b, kind, arg, lo: Number(x), hi: Number(y) };
      if (isView(n)) {
        requireIR(roots.includes(arg) || (arg === "a|b" && kind === "read"), "view root");
        requireIR(
          /^\d+$/.test(x) && /^\d+$/.test(y) && !more.length && n.lo <= n.hi && n.hi <= 8,
          "bounds",
        );
      } else
        requireIR(
          (isUse(n) || (["write", "take"].includes(kind) && roots.includes(arg))) &&
            !!arg &&
            x === undefined,
          "operation " + id,
        );
      nodes.set(id, n);
      next.set(
        id,
        i + 1 < ids.length
          ? [ids[i + 1]]
          : succ.map((s) => {
              requireIR(exits.includes(s) || blocks.includes(s), "edge " + s);
              return exits.includes(s) ? s : g.blocks[s][0];
            }),
      );
    }
  }
  requireIR(nodes.size === Object.keys(g.ops).length, "missing instructions");
  for (const n of nodes.values())
    if (isUse(n)) {
      const d = nodes.get(n.arg);
      requireIR(
        d && isView(d) && d.lo < d.hi && (n.kind !== "bump" || d.kind === "edit"),
        "invalid view use " + n.id,
      );
    }
  const entry = g.blocks[blocks[0]][0],
    seen = new Set([entry]);
  for (const id of seen) for (const s of next.get(id) ?? []) seen.add(s);
  requireIR(
    [...nodes.keys()].every((id) => seen.has(id)),
    "unreachable block",
  );
  return { entry, next, nodes };
}
export function check(g: Graph) {
  const { entry, next, nodes } = graph(g);
  const ids = [...nodes.keys()];
  const table = () => new Map(ids.map((id) => [id, new Set<string>()] as const));
  const live = table(),
    ended = table();
  // live[id] is the set required immediately before id. A definition kills
  // the previous iteration's instance. ended[id] is may-consumed on entry.
  let changed = true,
    passes = 0;
  function add(set: Set<string>, item: string) {
    if (!set.has(item)) {
      changed = true;
      set.add(item);
    }
  }
  while (changed) {
    changed = false;
    passes++;
    for (const id of [...ids].reverse()) {
      const n = nodes.get(id)!;
      const here = live.get(id)!;
      if (isUse(n)) add(here, n.arg);
      for (const s of next.get(id)!) for (const v of live.get(s) ?? []) if (v !== id) add(here, v);
    }
    for (const id of ids) {
      const n = nodes.get(id)!;
      for (const s of next.get(id)!) {
        if (!ended.has(s)) continue;
        const into = ended.get(s)!;
        for (const r of ended.get(id)!) add(into, r);
        if (n.kind === "take") add(into, n.arg);
      }
    }
  }
  // A view needed on entry has at least one use reachable without its definition.
  const errors: { code: string; block: string; at: string; related: string }[] = [];
  function report(id: string, code: string, related: string) {
    errors.push({ code, block: nodes.get(id)!.block, at: id, related });
  }
  for (const v of live.get(entry)!) report(entry, "not_defined_on_all_paths", v);
  for (const n of nodes.values()) {
    if (isUse(n)) continue;
    for (const root of n.arg.split("|"))
      if (ended.get(n.id)!.has(root)) report(n.id, "possibly_consumed", root);
    for (const v of live.get(n.id)!) {
      const d = nodes.get(v)!;
      if (!sharedRoot(d.arg, n.arg)) continue;
      if (!isView(n)) report(n.id, "owner_conflict", v);
      else if (
        (d.kind === "edit" || n.kind === "edit") &&
        Math.max(n.lo, d.lo) < Math.min(n.hi, d.hi)
      )
        report(n.id, "overlap", v);
    }
  }
  const dump = (t: Map<string, Set<string>>) =>
    Object.fromEntries([...t].map(([k, s]) => [k, [...s].sort()]));
  return { accepted: !errors.length, errors, passes, live: dump(live), ended: dump(ended) };
}
// Execute one concrete path after checking all paths. Storage is never cloned.
export function run(g: Graph, path: string[], choose: "a" | "b" = "a") {
  const verdict = check(g);
  requireIR(verdict.accepted, JSON.stringify(verdict.errors));
  const { nodes } = graph(g);
  const storage = new Map(roots.map((r, i) => [r, new Uint8Array(8).fill(i + 1)]));
  const views = new Map<string, Uint8Array>(),
    reads: number[] = [],
    events: string[] = [];
  requireIR(path[0] === Object.keys(g.blocks)[0] && exits.includes(path.at(-1)!), "path");
  function dispose(r: string, mode: string) {
    requireIR(storage.delete(r), "double disposal");
    events.push(mode + " " + r);
  }
  for (const [i, b] of path.slice(0, -1).entries()) {
    requireIR(g.edges[b]?.includes(path[i + 1]), "invalid path");
    for (const id of g.blocks[b]) {
      const n = nodes.get(id)!;
      if (isView(n)) {
        const root = storage.get(n.arg === "a|b" ? choose : n.arg)!;
        const view = root.subarray(n.lo, n.hi);
        requireIR(
          view.buffer === root.buffer && view.byteOffset === root.byteOffset + n.lo,
          "storage",
        );
        views.set(id, view);
      } else if (n.kind === "use") reads.push(views.get(n.arg)![0]);
      else if (n.kind === "bump") views.get(n.arg)![0]++;
      else if (n.kind === "write") storage.get(n.arg)![0]++;
      else dispose(n.arg, "take");
    }
  }
  for (const r of [...storage.keys()].reverse()) dispose(r, "drop");
  return { exit: path.at(-1), events, reads };
}

// Recover one witness only when a diagnostic is requested.
export function explain(g: Graph) {
  const { nodes, next, entry } = graph(g);
  const analysis = check(g);
  function witness(start: string, target: (n: Inst) => boolean, stop?: string) {
    const prev = new Map<string, string>([[start, ""]]);
    for (const id of prev.keys()) {
      const n = nodes.get(id)!;
      if (id === stop) continue;
      if (target(n)) {
        const path: string[] = [];
        for (let p = id; p; p = prev.get(p)!) path.push(p);
        return path.reverse();
      }
      for (const s of next.get(id)!) if (nodes.has(s) && !prev.has(s)) prev.set(s, id);
    }
    throw Error("missing witness");
  }
  return analysis.errors.map((error) => {
    const { code, at, related } = error;
    if (code === "possibly_consumed") {
      const from = witness(
        entry,
        (n) => n.kind === "take" && n.arg === related && reaches(n.id, at),
      );
      function reaches(id: string, end: string) {
        const seen = new Set(next.get(id)!);
        for (const s of seen) {
          if (s === end) return true;
          for (const t of next.get(s) ?? []) seen.add(t);
        }
        return false;
      }
      const source = from.at(-1)!;
      const suffix = next
        .get(source)!
        .filter((s) => s === at || reaches(s, at))
        .map((s) => witness(s, (n) => n.id === at))
        .sort((a, b) => a.length - b.length)[0];
      return { ...error, path: [...from, ...suffix] };
    }
    return { ...error, path: witness(at, (n) => isUse(n) && n.arg === related, related) };
  });
}
