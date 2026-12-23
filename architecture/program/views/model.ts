import * as comparisons from "../comparisons";
import { bad, none, classify, payload } from "../optional/types";
import { flatten } from "../projections/lower";
import { readModule, type Module, type Expr } from "../parse";
import { check } from "../../core/check";
import { Fault } from "../../syntax/parse";

type Parts = Map<string, Uint8Array>;
type Value = typeof bad | typeof none | Parts | Uint8Array | bigint | boolean;
type Frame = Map<string, Value>;
type Stats = {
  failure?: string;
  events?: string[];
  fallbacks?: number;
  slices: number;
  owners: number;
  calls: number;
};
type Eval = (env: Frame, s: Stats) => Value;
type Term = {
  successType?: string;
  errorId?: string;
  fields?: Map<string, string[]>;
  type: string;
  roots: string[];
  eval: Eval;
  owner?: boolean;
  loan?: string;
};
type Plan = {
  errorId?: string;
  fallible?: boolean;
  nullable?: boolean;
  recordParams: boolean;
  fields?: Map<string, number[]>;
  params: string[];
  type: string;
  roots: number[];
  call: (args: Value[], stats: Stats) => Value;
};
type Summary = {
  fields?: Record<string, number[]>;
  fn: string;
  slots?: string[];
  earlyOps?: string[];
  guards?: string[][];
  params: string[];
  result: string;
  sources: number[];
  origins: string[];
  actual: string[];
  mode: string;
  calls: string[];
  ops: string[];
};
const primitives = ["slice", "pick", "byte", "len", "touch", "release"];
function fail(code: string, at: number, msg: string): never {
  throw new Fault(code, at, msg);
}
function requireType(x: Term, type: string, at: number) {
  if (x.type !== type) fail("type", at, "expected " + type + ", got " + x.type);
}
const unique = (xs: string[]) => [...new Set(xs)].sort();
function index(x: Value, length: number, at: number) {
  if (typeof x !== "bigint" || x < 0n || x > BigInt(length))
    fail("bounds", at, "offset outside the current view");
  return Number(x);
}
export function build(
  files: Record<string, string>,
  profile: "bytes" | "fields" | "whole" | "paths" | "optional" | "unified" = "bytes",
  parsed?: ReadonlyMap<string, Module>,
  imports?: {
    ordinary: ReadonlySet<string>;
    resolve: (
      m: Module,
      caller: string,
      target: string,
      arity: number,
      at: number,
    ) => (args: bigint[]) => bigint;
  },
) {
  const unified = profile === "unified";
  const optional = profile === "optional" || unified;
  const paths = profile === "paths" || optional;
  const records = profile !== "bytes";
  const modules = new Map<string, Module>(),
    plans = new Map<string, Plan>(),
    active = new Set<string>(),
    summaries: Summary[] = [];
  let current = "";
  function link(m: Module, name: string, site: number): Plan {
    current = m.name;
    const id = m.name + "." + name;
    const cached = plans.get(id);
    if (cached) return cached;
    const original = m.functions.get(name) ?? fail("unknown", site, id);
    if (optional && original.params.some((p) => m.data.get(p.type)?.kind === "enum"))
      fail("parameter", original.at, "error values are restricted to Result");
    const { f, bindings } = paths
      ? flatten(m, original)
      : { f: original, bindings: new Map<string, { type: string; keys: string[] }>() };
    if (active.has(id)) fail("recursive", site, id);
    active.add(id);
    const shape =
      optional &&
      (!unified ||
        f.out.endsWith("?") ||
        f.out.startsWith("Option<") ||
        f.out.startsWith("Result<"))
        ? classify(m, parsed ?? modules, f)
        : undefined;
    const record = m.data.get(shape?.borrowed ? shape.recordName : f.out);
    const output = shape?.payload ?? (record ? m.name + "." + f.out : f.out);
    const borrows = f.viewResult || shape?.borrowed;
    if ((record && (!borrows || f.from.length)) || (!record && f.fieldFrom))
      fail("record_signature", f.at, id);
    if (
      f.generic ||
      primitives.includes(name) ||
      (!shape && !(f.viewResult ? f.out === "Bytes" || record : ["U64", "Bool"].includes(f.out)))
    )
      fail("signature", f.at, id);
    const inputs = f.params.filter((p) => p.type === "Bytes").map((p) => p.name);
    const env = new Map<string, Term>(),
      ops: string[] = [],
      sites: number[] = [],
      calls: string[] = [];
    const steps: Eval[] = [];
    function emit(op: string, at: number) {
      ops.push(op);
      sites.push(at);
    }
    const ref =
      (n: string): Eval =>
      (frame) =>
        frame.get(n)!;
    for (const p of f.params) {
      if (
        env.has(p.name) ||
        !(p.type === "Bytes"
          ? p.mode === "read"
          : p.mode === "copy" && ["U64", "Bool"].includes(p.type))
      )
        fail("parameter", p.at, p.name);
      env.set(p.name, {
        type: p.type,
        roots: p.type === "Bytes" ? [p.name] : [],
        eval: ref(p.name),
      });
      if (p.type === "Bytes") emit("let " + p.name + " input", p.at);
    }
    for (const [binding, { type, keys }] of bindings) {
      const fields = new Map(keys.map((k) => [k, [binding + "." + k]] as [string, string[]]));
      env.set(binding, { type, fields, roots: [...fields.values()].flat(), eval: ref(binding) });
    }
    if (f.from.some((n) => !inputs.includes(n)) || unique(f.from).length !== f.from.length)
      fail("source", f.at, "expected distinct read Bytes parameters");
    if (borrows && f.pub && inputs.length > 1 && !f.from.length && !f.fieldFrom)
      fail("public_origins", f.at, "declare public result origins with from");
    function expr(e: Expr): Term {
      const { at, name, args } = e;
      if (unified && (comparisons.full ? comparisons.operators.includes(e.op ?? "") : e.op === "<" || e.op === "==" || e.op === "!=")) {
        const left = expr(args![0]),
          right = expr(args![1]);
        const type = comparisons.full && left.type === "Bool" && !comparisons.order.includes(e.op!) ? "Bool" : "U64";
        requireType(left, type, at);
        requireType(right, type, at);
        return {
          type: "Bool",
          roots: [],
          eval: (frame, s) => {
            const a = left.eval(frame, s) as bigint,
              b = right.eval(frame, s) as bigint;
            return comparisons.compare(e.op!, a, b);
          },
        };
      }
      if (optional && e.op === "?.") {
        const arg = args![0],
          source = env.get(arg.name);
        if (arg.op || arg.args || !source?.type.endsWith("?") || !source.fields)
          fail("safe_receiver", at, "expected a named optional record after Result propagation");
        const roots = source.fields.get(name) ?? fail("field", at, name);
        const key = arg.name + "." + name;
        emit("use " + key, at);
        return {
          type: "Bytes?",
          roots,
          eval: (frame) => {
            if (frame.get(arg.name) === none) return none;
            const v = frame.get(key);
            if (!(v instanceof Uint8Array)) throw Error("inactive optional field " + key);
            return v;
          },
        };
      }
      if (optional && e.op === "?:") {
        const left = expr(args![0]),
          right = expr(args![1]);
        const target = left.type === "U64?" ? "U64" : "Bytes";
        requireType(left, target + "?", at);
        requireType(right, target, at);
        return {
          type: target,
          roots: unique([...left.roots, ...right.roots]),
          eval: (frame, s) => {
            const v = left.eval(frame, s);
            if (v !== none) return v;
            s.fallbacks = (s.fallbacks ?? 0) + 1;
            return right.eval(frame, s);
          },
        };
      }
      if (e.base || e.receiver || e.op) fail("expression", at, name);
      if (!args) {
        if (/^\d+$/.test(name)) {
          const n = BigInt(name);
          if (n > 0xffffffffffffffffn) fail("range", at, name);
          return { type: "U64", roots: [], eval: () => n };
        }
        if (name === "true" || name === "false")
          return { type: "Bool", roots: [], eval: () => name === "true" };
        if (name.startsWith('"')) fail("temporary_view", at, "bind an owner first");
        if (records && name.includes(".")) {
          const [local, key] = name.split(".");
          if (optional && env.get(local)?.type.endsWith("?"))
            fail("unsafe_projection", at, "use ?. on " + local);
          const roots = env.get(local)?.fields?.get(key) ?? fail("field", at, name);
          emit((bindings.has(local) ? "read " : "use ") + local + "." + key, at);
          return {
            type: "Bytes",
            roots,
            eval: (frame) => {
              const bytes = frame.get(name);
              if (!(bytes instanceof Uint8Array)) throw Error("inactive field " + name);
              return bytes;
            },
          };
        }
        const t = env.get(name) ?? fail("unknown", at, name);
        if (t.fields) fail("whole_value", at, "project a field of " + name);
        if (t.type === "Bytes" || t.type === "Bytes?")
          emit(t.loan ? "use " + t.loan : "read " + name, at);
        return t;
      }
      const [mod, member] = name.split(".");
      if (member && imports?.ordinary.has(mod)) {
        const call = imports.resolve(m, id, name, args.length, at);
        const terms = args.map(expr);
        terms.forEach((x, i) => requireType(x, "U64", args[i].at));
        calls.push(name);
        return {
          type: "U64",
          roots: [],
          eval: (frame, stats) => {
            const values = terms.map((t) => t.eval(frame, stats) as bigint);
            return call(values);
          },
        };
      }
      const provider = member ? (m.imports.has(mod) ? modules.get(mod) : undefined) : m;
      const formal = paths ? provider?.functions.get(member ?? mod)?.params : undefined;
      if (formal && args.length !== formal.length) fail("arity", at, name);
      const expanded = args.flatMap((arg, i) => {
        const type = formal?.[i].type;
        const data = type && provider?.data.get(type);
        if (!data) return [arg];
        const actual = env.get(arg.name);
        if (
          arg.args ||
          arg.op ||
          arg.base ||
          !actual?.fields ||
          actual.type !== provider!.name + "." + type
        )
          fail("record_argument", arg.at, "expected a named " + type);
        return data.fields.map((field) => ({ name: arg.name + "." + field.name, at: arg.at }));
      });
      const children = expanded.map(expr);
      const run =
        (evalCall: (values: Value[], s: Stats) => Value): Eval =>
        (frame, s) =>
          evalCall(
            children.map((c) => c.eval(frame, s)),
            s,
          );
      const signature = (...types: string[]) => {
        if (types.length !== children.length) fail("arity", at, name);
        types.forEach((type, i) => requireType(children[i], type, expanded[i].at));
      };
      const bytes = "Bytes",
        num = "U64";
      if (name === "slice" || name === "byte" || name === "len") {
        signature(bytes, ...(name === "len" ? [] : name === "slice" ? [num, num] : [num]));
        return {
          type: name === "slice" ? bytes : num,
          roots: name === "slice" ? children[0].roots : [],
          eval: run(([data, a, b], stats) => {
            const x = data as Uint8Array;
            if (name === "len") return BigInt(x.byteLength);
            const lo = index(a, x.byteLength, at);
            if (name === "byte") {
              if (lo === x.byteLength) fail("bounds", at, "no byte at end");
              return BigInt(x[lo]);
            }
            const hi = index(b, x.byteLength, at);
            if (lo > hi) fail("bounds", at, "reversed slice");
            const v = x.subarray(lo, hi);
            if (
              v.buffer !== x.buffer ||
              v.byteOffset !== x.byteOffset + lo ||
              v.byteLength !== hi - lo
            )
              throw Error("view storage invariant");
            stats.slices++;
            return v;
          }),
        };
      }
      if (name === "pick") {
        signature("Bool", bytes, bytes);
        return {
          type: bytes,
          roots: unique([...children[1].roots, ...children[2].roots]),
          eval: run(([flag, a, b]) => (flag ? a : b)),
        };
      }
      const ctor = m.data.get(name);
      if (ctor && !ctor.borrowed) fail("constructor", at, name);
      if (ctor) {
        const keys = ctor.fields.map((f) => f.name);
        signature(...keys.map(() => "Bytes"));
        return {
          type: m.name + "." + name,
          roots: unique(children.flatMap((c) => c.roots)),
          fields: new Map(keys.map((k, i) => [k, children[i].roots])),
          eval: run((values) => new Map(keys.map((k, i) => [k, values[i] as Uint8Array]))),
        };
      }
      const [a, b] = name.split(".");
      const dep = b ? (m.imports.has(a) ? modules.get(a) : undefined) : m;
      if (!dep) fail("import", at, a);
      if (b && !dep.functions.get(b)?.pub) fail("private", at, name);
      const target = link(dep, b ?? a, at);
      current = m.name;
      calls.push(dep.name + "." + (b ?? a));
      signature(...target.params);
      return {
        errorId: target.errorId,
        successType: target.fallible ? target.type : undefined,
        type: target.fallible ? "Result<" + target.type + ", " + target.errorId + ">" : target.type,
        fields:
          target.fields &&
          new Map(
            [...target.fields].map(([k, slots]) => [
              k,
              unique(slots.flatMap((i) => children[i].roots)),
            ]),
          ),
        roots: unique(target.roots.flatMap((i) => children[i].roots)),
        eval: run(target.call),
      };
    }
    function returned(e: Expr): Term {
      if (shape) {
        const inner = payload(e, shape);
        if (inner === bad || inner === none)
          return {
            type: output,
            roots: [],
            fields: record
              ? new Map(record.fields.map((k) => [k.name, [] as string[]]))
              : undefined,
            eval: (_, s) => {
              if (unified && inner === bad)
                s.failure = shape.errorId + "." + e.args![0].name.split(".")[1];
              return inner;
            },
          };
        const t = expr(inner);
        requireType(
          t,
          shape.nullable
            ? shape.borrowed
              ? m.name + "." + shape.recordName
              : shape.recordName
            : output,
          e.at,
        );
        return { ...t, type: output };
      }
      // Reconstruct a whole result only from live projections of the same nominal type.
      const named =
        paths && record && !e.args && !e.op && !e.base && !e.receiver && env.get(e.name);
      if (named && named.fields && named.type === m.name + "." + f.out) {
        return expr({
          name: f.out,
          at: e.at,
          args: record!.fields.map((field) => ({ name: e.name + "." + field.name, at: e.at })),
        });
      }
      return expr(e);
    }
    let result: Term | undefined;
    const guards: { condition: Term; term: Term; cut: number; ops: string[] }[] = [];
    const owners: string[] = [];
    // Input field paths are independent root slots in this profile.
    function verify(traceOps: string[], offsets: number[]) {
      const aliases = new Map(
        inputs
          .filter((n) => n.includes("."))
          .map((n, i) => [n, "s" + i + "_" + n.replace(".", "_")]),
      );
      const occupied = new Set([...env.keys(), ...f.block.map((s) => s.name)]);
      for (const [key, v] of aliases) {
        let alias = v;
        while (occupied.has(alias)) alias += "_";
        aliases.set(key, alias);
      }
      const normalized = aliases.size
        ? traceOps.map((op) =>
            op.replace(/[a-z]\w*\.[a-z]\w*/g, (path) => aliases.get(path) ?? path),
          )
        : traceOps;
      const trace = check(normalized).traces[0];
      if ("code" in trace && trace.code)
        fail(trace.code, offsets[trace.at! - 1], trace.operation + " " + JSON.stringify(trace));
    }
    site = f.at;
    for (const stmt of f.block) {
      const { kind, name = "", at, value: e } = stmt;
      site = at;
      if (result) fail("unreachable", at, id);
      if (paths && kind === "if") {
        const yes = stmt.arms![0].body;
        if (
          (!optional && guards.length) ||
          stmt.arms![1].body.length ||
          yes.length !== 1 ||
          yes[0].kind !== "return"
        )
          fail("guard", at, "one early return supported");
        const condition = expr(e);
        requireType(condition, "Bool", at);
        const mark = ops.length;
        const term = returned(yes[0].value);
        requireType(term, output, at);
        const branch = [...ops, "exit"];
        verify(branch, [...sites, at]);
        guards.push({ condition, term, cut: steps.length, ops: branch });
        ops.length = mark;
        sites.length = mark;
        continue;
      }
      if (kind === "return") {
        result = returned(e);
        requireType(result, output, at);
        continue;
      }
      if (
        kind === "call" &&
        ["touch", "release"].includes(e.name) &&
        !e.base &&
        !e.receiver &&
        !e.op
      ) {
        const edit = e.name === "touch",
          arg = e.args?.[0],
          place = arg?.args?.[0];
        if (
          e.args?.length !== 1 ||
          arg?.op !== (edit ? "edit" : "take") ||
          !place ||
          place.op ||
          place.args
        )
          fail("mode", at, e.name);
        if (!env.get(place.name)?.owner) fail("not_owned", at, place.name);
        emit((edit ? "write " : "drop ") + place.name, at);
        const invalidate: string[] = [];
        for (const [binding, t] of env)
          for (const [field, roots] of t.fields ?? []) {
            if (roots.includes(place.name)) invalidate.push(binding + "." + field);
          }
        steps.push((frame, s) => {
          for (const key of invalidate) frame.delete(key);
          const x = frame.get(place.name) as Uint8Array;
          if (edit) {
            if (!x.length) fail("bounds", at, "empty owner");
            x[0] ^= 1;
          } else {
            frame.delete(place.name);
            s.events?.push("take " + place.name);
          }
          return true;
        });
        continue;
      }
      if (!["val", "var"].includes(kind) || env.has(name)) fail("binding", at, name);
      if (!e.args && !e.op && e.name.startsWith('"')) {
        emit((kind === "var" ? "var " : "let ") + name + " resource", at);
        owners.push(name);
        env.set(name, { type: "Bytes", roots: [name], owner: true, eval: ref(name) });
        steps.push((frame, s) => {
          s.owners++;
          const v = new TextEncoder().encode(e.name.slice(1, -1));
          frame.set(name, v);
          return true;
        });
        continue;
      }
      if (kind === "var") fail("mutable_view", at, name);
      const propagate = optional && e.op === "?";
      const t = expr(propagate ? e.args![0] : e);
      if (propagate) {
        if (!shape?.fallible || !t.successType || shape.errorId !== t.errorId)
          fail("propagation", at, "postfix ? requires compatible Result boundaries");
        t.type = t.successType;
        verify([...ops, "exit"], [...sites, at]);
      } else if (optional && t.successType)
        fail("unhandled_result", at, "propagate with postfix ?");
      const loan = t.type === "Bytes" || t.type === "Bytes?" ? name : undefined;
      if (loan) emit("loan " + name + " read " + t.roots.join("|"), at);
      const fields =
        t.fields &&
        new Map(
          [...t.fields].map(([key, actual]) => {
            const roots = profile === "whole" ? t.roots : actual;
            emit("loan " + name + "." + key + " read " + roots.join("|"), at);
            return [key, roots] as const;
          }),
        );
      env.set(name, { type: t.type, fields, roots: t.roots, loan, eval: ref(name) });
      steps.push((frame, s) => {
        const value = t.eval(frame, s);
        if (value === bad) return bad;
        if (value instanceof Map) {
          for (const [key, v] of value) frame.set(name + "." + key, v);
        } else frame.set(name, value);
        return true;
      });
    }
    if (!result) fail("missing_return", f.at, id);
    for (const early of guards) {
      result.roots = unique([...result.roots, ...early.term.roots]);
      if (result.fields)
        result.fields = new Map(
          [...result.fields].map(([key, origins]) => [
            key,
            unique([...origins, ...early!.term.fields!.get(key)!]),
          ]),
        );
    }
    const actual = unique(result.roots);
    let roots = f.from.length ? unique(f.from) : actual;
    const fields = record ? new Map<string, number[]>() : undefined;
    if (record && fields) {
      if (f.fieldFrom && Object.keys(f.fieldFrom).length !== record.fields.length)
        fail("field_contract", f.at, id);
      const all: string[] = [];
      for (const { name: key } of record.fields) {
        const found = result.fields!.get(key)!;
        const declared = f.fieldFrom ? f.fieldFrom[key] : found;
        if (
          !declared ||
          (declared.some((n) => !inputs.includes(n)) && f.fieldFrom) ||
          unique(declared).length !== declared.length
        )
          fail("field_contract", f.at, key);
        for (const n of found) {
          if (!inputs.includes(n)) fail("local_escape", site, key + " from " + n);
          if (!declared.includes(n)) fail("field_origin", site, key + " missing " + n);
        }
        fields.set(
          key,
          declared.map((n) => f.params.findIndex((p) => p.name === n)).sort((a, b) => a - b),
        );
        all.push(...declared);
      }
      roots = unique(all);
    }
    if (borrows) {
      if (
        (!actual.length && !(shape?.borrowed && f.fieldFrom)) ||
        actual.some((n) => !inputs.includes(n))
      )
        fail("local_escape", site, actual.join("|"));
      if (actual.some((n) => !roots.includes(n)))
        fail("origin", site, "missing source in " + roots.join("|"));
    }
    emit("exit", site);
    verify(ops, sites);
    const params = f.params.map((p) => p.type);
    const plan: Plan = {
      fallible: shape?.fallible,
      nullable: shape?.nullable,
      recordParams: bindings.size > 0,
      errorId: shape?.errorId,
      type: result.type,
      fields,
      params,
      roots: roots.map((n) => f.params.findIndex((p) => p.name === n)),
      call: (args, stats) => {
        if (++stats.calls > 4096) fail("budget", f.at, id);
        const frame = new Map(f.params.map((p, i) => [p.name, args[i]] as const));
        function execute(): Value {
          let cursor = 0;
          for (const guard of guards) {
            while (cursor < guard.cut) if (steps[cursor++](frame, stats) === bad) return bad;
            if (guard.condition.eval(frame, stats)) return guard.term.eval(frame, stats);
          }
          while (cursor < steps.length) if (steps[cursor++](frame, stats) === bad) return bad;
          return result!.eval(frame, stats);
        }
        const out = execute();
        if (optional)
          for (let i = owners.length - 1; i >= 0; i--)
            if (frame.delete(owners[i])) stats.events!.push("drop " + owners[i]);
        // Independent runtime oracle for the experiment, not a proposed ABI check.
        const within = (view: Uint8Array, slots: number[]) =>
          slots.some((i) => {
            const src = args[i] as Uint8Array;
            return (
              src.buffer === view.buffer &&
              src.byteOffset <= view.byteOffset &&
              view.byteOffset + view.byteLength <= src.byteOffset + src.byteLength
            );
          });
        if (out instanceof Uint8Array && !within(out, plan.roots))
          throw Error("view outside declared origin");
        if (out instanceof Map)
          for (const [key, v] of out) {
            if (!within(v, fields!.get(key)!)) throw Error("wrong origin for " + key);
          }
        return out;
      },
    };
    summaries.push({
      fn: id,
      ...(paths
        ? {
            slots: f.params.map((p) => p.name),
            earlyOps: guards[0]?.ops,
            ...(optional ? { guards: guards.map((g) => g.ops) } : {}),
          }
        : {}),
      params,
      result: shape?.canonical ?? (f.viewResult ? "view " + f.out : f.out),
      sources: [...plan.roots].sort((a, b) => a - b),
      origins: roots,
      actual,
      ...(fields ? { fields: Object.fromEntries(fields) } : {}),
      mode: !borrows ? "scalar" : f.fieldFrom || f.from.length ? "declared" : "inferred",
      calls,
      ops,
    });
    plans.set(id, plan);
    active.delete(id);
    return plan;
  }
  try {
    for (const [file, source] of Object.entries(files)) {
      current = file;
      const m = parsed?.get(file) ?? readModule(source, true, records, paths, optional);
      if (
        modules.has(m.name) ||
        [...m.data.values()].some(
          (d) =>
            !d.borrowed &&
            !(optional && d.kind === "enum" && d.fields.length > 0 && !d.caseFields?.size),
        ) ||
        m.protocols.size ||
        m.extensions.size ||
        m.implementations.length ||
        m.mappings.length
      )
        fail("module", 0, m.name);
      modules.set(m.name, m);
    }
    for (const m of modules.values()) {
      current = m.name;
      for (const [dep, at] of m.imports)
        if (!modules.has(dep) && !imports?.ordinary.has(dep)) fail("import", at, dep);
      for (const [name, f] of m.functions) link(m, name, f.at);
    }
    return {
      accepted: true as const,
      summaries,
      describe(id: string) {
        const p = plans.get(id);
        if (!p) return;
        const { nullable, fallible, errorId, recordParams } = p;
        return { nullable, fallible, errorId, recordParams };
      },
      invoke(entry: string, args: Value[] = []) {
        const p = plans.get(entry);
        if (!p || p.params.length !== args.length) throw Error("entry signature");
        p.params.forEach((type, i) => {
          const v = args[i];
          if (
            !(type === "U64"
              ? typeof v === "bigint" && v >= 0n && v <= 0xffffffffffffffffn
              : type === "Bool"
                ? typeof v === "boolean"
                : v instanceof Uint8Array)
          )
            throw Error("entry type");
        });
        const stats = { slices: 0, owners: 0, calls: 0 };
        if (optional) {
          stats.events = [];
          stats.fallbacks = 0;
        }
        const result = p.call(args, stats);
        const wrap = (result: Uint8Array) =>
          Object.freeze({
            length: result.byteLength,
            byte: (i: bigint) => BigInt(result[index(i, result.byteLength - 1, 0)]),
            shares: (owner: Uint8Array, offset: number) =>
              owner.buffer === result.buffer &&
              owner.byteOffset + offset === result.byteOffset &&
              offset >= 0 &&
              offset + result.length <= owner.length,
          });
        const value =
          result instanceof Map
            ? Object.freeze(Object.fromEntries([...result].map(([k, v]) => [k, wrap(v)])))
            : result instanceof Uint8Array
              ? wrap(result)
              : result;
        return {
          value,
          stats,
          ...(optional
            ? {
                tag:
                  result === bad ? "err" : result === none ? "none" : p.fallible ? "ok" : "value",
              }
            : {}),
        };
      },
    };
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    return {
      accepted: false as const,
      error: {
        module: current,
        at: e.at,
        ...e.report(modules.get(current)?.src ?? files[current] ?? ""),
      },
    };
  }
}
