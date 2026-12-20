import { Fault, parse, shape, type Style, type Data, type Param } from "./parse";
const scalars = new Set(["Bool", "U8", "U32", "U64", "I32", "I64"]);
const primitives = new Set([...scalars, "String", "Bytes", "Unit", "Result"]);
function fail(code: string, at: number, msg: string): never {
  throw new Fault(code, at, msg);
}
function unique<T extends { name: string; at: number }>(xs: T[]) {
  const m = new Map<string, T>();
  for (const x of xs) {
    if (m.has(x.name)) fail("duplicate", x.at, "duplicate " + x.name);
    m.set(x.name, x);
  }
  return m;
}
function args(type: string): string[] {
  if (!type.includes("<")) return [];
  const s = type.slice(type.indexOf("<") + 1, -1);
  let start = 0,
    depth = 0;
  const result = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "<") depth++;
    if (s[i] === ">") depth--;
    if (s[i] === "," && !depth) {
      result.push(s.slice(start, i));
      start = i + 2;
    }
  }
  return [...result, s.slice(start)];
}
export function check(src: string, style: Style) {
  const declarations = parse(src, style);
  const symbols = unique(declarations);
  const data = new Map(
    declarations.filter((d): d is Data => d.kind !== "fn").map((d) => [d.name, d]),
  );
  const deps = dependencies(declarations);
  const edges = new Map<string, Set<string>>();
  function validate(t: string, at: number, g = "", root = "", allowUnit = false) {
    const core = t.replace(/\?$/, ""),
      name = core.split("<")[0],
      children = args(core);
    if (!primitives.has(name) && !data.has(name) && name !== g)
      fail("unknown_type", at, "unknown type " + name);
    if (name === "Unit" && (!allowUnit || t !== "Unit"))
      fail("unit", at, "Unit only denotes no result");
    if (children.length !== (name === "Result" ? 2 : 0))
      fail("arity", at, "invalid type arguments for " + name);
    if (name === "Result" && data.get(children[1])?.kind !== "enum")
      fail("error_type", at, "error must be a declared enum");
    if (root && data.has(name)) edges.get(root)!.add(name);
    for (const c of children) validate(c, at, g, root);
  }
  for (const d of declarations) {
    if (primitives.has(d.name) || d.name === "Copy")
      fail("reserved_type", d.at, "reserved " + d.name);
    if (d.kind === "fn") continue;
    edges.set(d.name, new Set());
    unique(d.fields);
    if (d.kind === "enum" && !d.fields.length)
      fail("empty_enum", d.at, "need at least one variant");
    if (d.kind === "struct") for (const f of d.fields) validate(f.type, f.at, "", d.name);
  }
  const done = new Set<string>();
  function visit(name: string, path: string[]) {
    if (done.has(name)) return;
    if (path.includes(name))
      fail("recursive_layout", data.get(name)!.at, [...path, name].join(" -> "));
    for (const next of edges.get(name)!) visit(next, [...path, name]);
    done.add(name);
  }
  for (const name of data.keys()) visit(name, []);
  for (const f of declarations) {
    if (f.kind !== "fn") continue;
    const ps = unique(f.params),
      g = f.generic;
    if (g && (primitives.has(g) || symbols.has(g) || g === "Copy"))
      fail("shadow", f.at, "type parameter shadows " + g);
    const copyable = (t: string) => scalars.has(t) || t === g;
    for (const p of f.params) {
      validate(p.type, p.at, g);
      if (p.mode === "copy" && !copyable(p.type))
        fail("need_mode", p.at, "choose read, edit or take for " + p.name);
    }
    validate(f.out, f.at, g, "", true);
    if (f.from.length) {
      if (f.out === "Unit" || f.out.includes("?") || f.out.startsWith("Result<"))
        fail("view_type", f.at, "view needs a plain type");
      if (new Set(f.from).size !== f.from.length)
        fail("duplicate_source", f.at, "duplicate view origin");
      for (const name of f.from)
        if (ps.get(name)?.mode !== "read") fail("source", f.at, "expected read parameter " + name);
    }

    const body = f.body;
    if (!body) continue;
    function resolve(v: { path: string; at: number }) {
      const [name, ...fields] = v.path.split(".");
      const p = ps.get(name);
      if (!p) fail("unknown_value", v.at, "unknown value " + name);
      let type = p.type;
      for (const segment of fields) {
        const d = data.get(type);
        const field = d?.kind === "struct" && d.fields.find((field) => field.name === segment);
        if (!field) fail("field", v.at, "no field " + segment + " on " + type);
        type = field.type;
      }
      return { p, type, whole: !fields.length };
    }
    function match(actual: string, expected: string, at: number) {
      if (actual !== expected) fail("type", at, "expected " + expected + ", got " + actual);
    }
    function owned(v: { path: string; at: number }) {
      const x = resolve(v);
      if (!copyable(x.type) && !(x.p.mode === "take" && x.whole))
        fail("not_owned", v.at, "cannot move " + v.path + " from here");
      return x.type;
    }
    if (body.kind === "get") {
      const x = resolve(body.value);
      if (f.from.length) {
        if (!f.from.includes(x.p.name))
          fail("origin", body.value.at, "undeclared origin " + x.p.name);
      } else owned(body.value);
      match(x.type, f.out, body.value.at);
    } else if (body.kind === "set") {
      const x = resolve(body.target);
      if (x.p.mode !== "edit")
        fail("not_edit", body.target.at, "edit required for " + body.target.path);
      match(owned(body.value), x.type, body.value.at);
      match("Unit", f.out, f.at);
    } else {
      const callee = symbols.get(body.callee.path);
      if (!callee || callee.kind !== "fn") fail("callee", body.callee.at, "unknown callee");
      if (callee.generic)
        fail("generic_call", body.callee.at, "generic application outside subset");
      if (body.args.length !== callee.params.length)
        fail("arguments", body.callee.at, "argument count");

      const roots = new Map<string, Param["mode"]>();
      body.args.forEach((v, i) => {
        const p = callee.params[i],
          x = resolve(v);
        if (v.mode !== p.mode) fail("argument_mode", v.at, "expected " + p.mode + " for " + p.name);
        match(x.type, p.type, v.at);
        if (v.mode === "edit" && x.p.mode !== "edit")
          fail("not_edit", v.at, "edit requires an editable root");
        if (v.mode === "take" && (x.p.mode !== "take" || !x.whole))
          fail("not_owned", v.at, "take requires a whole owned parameter");
        const prev = roots.get(x.p.name);
        if (prev && (prev === "edit" || prev === "take" || v.mode === "edit" || v.mode === "take"))
          fail("alias", v.at, "conflicting argument root " + x.p.name);
        roots.set(x.p.name, v.mode);
        if (callee.from.includes(p.name) && !f.from.includes(x.p.name))
          fail("origin", v.at, "missing forwarded source " + x.p.name);
      });
      if (!callee.from.length && f.from.length)
        fail("origin", body.callee.at, "cannot borrow a temporary result");
      match(callee.out, f.out, body.callee.at);
    }
  }
  return {
    api: declarations.map(shape),
    deps,
    unverified: declarations.filter((d) => d.kind === "fn" && !d.body).map((d) => d.name),
  };
}
function dependencies(ds: Decl[]) {
  const out: Record<string, string[]> = Object.create(null);
  const names = new Set(ds.filter((x) => x.kind !== "fn").map((x) => x.name));
  for (const d of ds) {
    const refs = new Set<string>();
    const types =
      d.kind === "fn" ? [d.out, ...d.params.map((p) => p.type)] : d.fields.map((f) => f.type);
    for (const t of types)
      for (const id of t.match(/[A-Za-z_][A-Za-z_0-9]*/g) ?? []) if (names.has(id)) refs.add(id);
    if (d.kind === "fn" && d.body?.kind === "call") refs.add(d.body.callee.path);
    out[d.name] = [...refs];
  }
  return out;
}
export function preview(before: string, after: string, style: Style) {
  const a = check(before, style);
  const ds = parse(after, style);
  unique(ds);
  const diff = delta(a, { api: ds.map(shape), deps: dependencies(ds), unverified: [] });
  try {
    check(after, style);
    return { ...diff, valid: true };
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    return { ...diff, valid: false, diagnostic: e.report(after) };
  }
}
export function delta(a: ReturnType<typeof check>, b: ReturnType<typeof check>) {
  const left = new Map(a.api.map((d) => [d.name, d])),
    right = new Map(b.api.map((d) => [d.name, d]));
  const changed = [...new Set([...left.keys(), ...right.keys()])].filter(
    (n) => JSON.stringify(left.get(n)) !== JSON.stringify(right.get(n)),
  );
  const all = new Set(changed);
  for (const n of all)
    for (const graph of [a.deps, b.deps])
      for (const [f, calls] of Object.entries(graph)) if (calls.includes(n)) all.add(f);
  return { changed, recheck: [...all].filter((n) => !changed.includes(n)) };
}
if (import.meta.main) {
  const [style, file, next] = process.argv.slice(2);
  if (!file) throw Error("usage: bun check.ts prefix|typed|bare file [candidate]");
  let src = "";
  try {
    src = await Bun.file(file).text();
    const base = check(src, style as Style);
    if (next) {
      const before = src;
      src = await Bun.file(next).text();
      console.log(JSON.stringify(preview(before, src, style as Style), null, 2));
    } else console.log(JSON.stringify(base, null, 2));
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    console.error(JSON.stringify(e.report(src)));
    process.exitCode = 1;
  }
}
