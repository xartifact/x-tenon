import * as comparisons from "./comparisons";
import { linkProtocols, requirements, key as witnessKey, type Registry, type Witness } from "./protocol";
import { linkGroups, linkMaps, type Conversion } from "./composition";
import { check as verifyInterface } from "../syntax/check";
import { printFn } from "../syntax/parse";
import { check } from "../core/check";
import { Fault } from "../syntax/parse";
import {
  readModule,
  type Module,
  type Payload,
  type Procedure,
  type Expr,
  type Stmt,
} from "./parse";

type Local = { type: string; mutable: boolean; owned: boolean; slot: string };
type Trace = { starts: number[]; ops: string[]; sites: number[]; path: string[] };
function fail(code: string, at: number, msg: string): never {
  throw new Fault(code, at, msg);
}
function variants(t: string): Record<string, string> {
  if (t.endsWith("?")) return { some: t.slice(0, -1), none: "Unit" };
  const result = /^Result<([A-Z]\w*\??), ([A-Z]\w*)>$/.exec(t);
  return result ? { ok: result[1], err: result[2] } : {};
}
function visible(m: Module, modules: Map<string, Module>) {
  const data = new Map(m.data);
  for (const [dep, at] of m.imports) {
    const unit = modules.get(dep) ?? fail("import", at, dep);
    for (const [name, d] of unit.data) {
      if (data.has(name)) fail("ambiguous", at, name);
      data.set(name, d);
    }
  }
  return data;
}
export type Fact = {
  lowered?: Expr;
  temporary?: "record" | "resource";
  argumentTable?: Map<string, Witness>;
  abstractMember?: string;
  borrow?: boolean;
  witness?: Witness;
  variant?: string;
  type: string;
  target?: string;
  fields?: string[];
  projection?: string;
  payload?: Payload;
  transfer?: boolean;
  conversion?: Conversion;
  failure?: { type: string; destination: number | "return" };
};
export type Plan = {
  registry: Registry;
  functions: Map<string, { file: string; fn: Procedure }>;
  facts: Map<Expr, Fact>;
};
export type ReceiverPolicy = "explicit" | "default-read" | "concise";
function procedure(
  m: Module,
  f: Procedure,
  modules: Map<string, Module>,
  scopes: ReadonlyMap<Module, Module["data"]>,
  owners: ReadonlyMap<object, string>,
  duplicates: ReadonlySet<string>,
  facts: Plan["facts"],
  rules: Map<string, Conversion>,
  registry: Registry,
  policy: ReceiverPolicy,
) {
  const data = scopes.get(m)!;
  // Hidden names are for inferred values only. They are not source imports.
  function localType(unit: Module, name: string) {
    const d = scopes.get(unit)!.get(name);
    if (d?.kind !== "struct" || data.get(name) === d) return name;
    const identity = owners.get(d)! + "." + name;
    data.set(identity, d);
    return identity;
  }
  function key(protocol: string, type: string, member: string) {
    const d = data.get(type);
    const target = d?.kind === "struct"
      ? duplicates.has(d.name) ? owners.get(d)! + "." + d.name : d.name
      : type;
    return witnessKey(protocol, target, member);
  }
  const defs = requirements(m, modules);
  const uses = new Set<string>();
  let env = new Map<string, Local>(),
    serial = 0;
  const routes: { at: number; operator: string; type: string; destination: number | "return" }[] =
    [];
  function linear(t: string) {
    const d = data.get(variants(t).err ?? t);
    return !!(d?.payloads || d?.members);
  }
  const declared = (type: string) => ({
    ...(data.get(type)?.payloads
      ? {
          payloads: Object.fromEntries(
            [...data.get(type)!.payloads!].sort(([a], [b]) => a.localeCompare(b)),
          ),
        }
      : {}),
    type,
    variants: data.get(type)!.fields.map((x) => x.name),
  });
  const catches: { at: number; type: string; variants: string[] }[] = [];
  const conversions = new Set<Conversion>();
  const calls = new Set<string>();
  const panicSites: number[] = [];
  const handlers: { at: number; type: string; paths: Trace[] }[] = [];
  const literalSlots: { slot: string; at: number }[] = [];
  const fresh = () => "v" + ++serial;
  let active: Trace[] = [{ starts: [], ops: [], sites: [], path: [] }],
    finished: Trace[] = [];
  const emit = (op: string, at: number) => {
    for (const t of active) {
      t.ops.push(op);
      t.sites.push(at);
    }
  };
  const fork = (tag: string) =>
    active.map((t) => ({
      starts: t.starts.slice(),
      ops: t.ops.slice(),
      sites: t.sites.slice(),
      path: t.path.concat(tag),
    }));
  function budget(n: number, at: number) {
    if (n + finished.length + handlers.reduce((n, h) => n + h.paths.length, 0) > 64)
      fail("budget", at, "more than 64 paths");
  }
  function end(at: number) {
    emit("exit", at);
    finished.push(...active);
    active = [];
  }
  function local(name: string, at: number) {
    return env.get(name) ?? fail("unknown", at, name);
  }
  function bind(
    name: string,
    type: string,
    at: number,
    mutable = false,
    owned = true,
    move?: string,
  ) {
    if (env.has(name)) fail("duplicate", at, name);
    if (mutable && linear(type)) fail("mutable_payload", at, name);
    if (type === "Unit") fail("unit", at, name);
    const slot = name + "_" + fresh();
    env.set(name, { type, mutable, owned, slot });
    emit(
      move
        ? "take " + move + " " + slot
        : (mutable ? "var " : "let ") +
            slot +
            " " +
            (type === "String" ? (owned ? "resource" : "record") : "scalar"),
      at,
    );
  }
  for (const p of f.params)
    bind(p.name, p.type, p.at, p.mode === "edit", p.mode === "take" || p.mode === "copy");
  function consume(e: Expr) {
    if (e.args || e.op) fail("place", e.at, e.name);
    const x = local(e.name, e.at);
    if (x.type !== "String" || !x.owned) fail("not_owned", e.at, e.name);
    facts.set(e, { type: x.type });
    return x.slot;
  }
  function expect(e: Expr, t: string) {
    const got = infer(e, t);
    if (got !== "Nothing" && got !== t) fail("type", e.at, "expected " + t + ", got " + got);
  }
  const bindings: {
    at: number;
    implicit: boolean;
    receiver: string;
    type: string;
    member: string;
    mode: string;
    target: string;
    kind: string;
  }[] = [];
  const accesses: {
    at: number;
    target: string;
    index: number;
    place?: string;
    mode: string;
    implicit: boolean;
    temporary: boolean;
  }[] = [];
  function tempType(expr: Expr) {
    const type = facts.get(expr)?.type ?? infer(expr);
    if (data.get(type)?.kind !== "struct" && type !== "String")
      fail("temporary_type", expr.at, type);
    return type;
  }
  function lower(e: Expr): Expr {
    if (!e.args || !e.name.includes(".")) return e;
    const [receiver, member] = e.name.split("."),
      at = e.at;
    if (e.base && policy !== "concise") fail("chain_profile", at, member);
    if (!e.receiver && !e.base) {
      if (!env.has(receiver)) return e;
      if (m.imports.has(receiver))
        fail(
          "receiver_collision",
          at,
          receiver +
            " names a module and a local. Use an explicit receiver mode or rename the local",
        );
      if (policy === "explicit")
        fail("receiver_mode", at, "expected read, edit or take before " + e.name);
    }
    const type = e.base ? tempType(e.base) : local(receiver, at).type;
    const candidates: { name: string; target: string; mode: string; kind: string }[] = [];
    // Resolve names before checking authority. A mode can never select an overload.
    function method(unit: Module) {
      const g = unit.functions.get(member),
        p = g?.params[0];
      if (!g || g.generic || !p || p.name !== "self" || localType(unit, p.type) !== type || p.mode === "copy")
        return;
      const target = unit.name + "." + member;
      if (unit !== m && !m.extensions.has(target)) return;
      candidates.push({
        name: unit === m ? member : target,
        target,
        mode: p.mode,
        kind: unit === m ? "local" : "extension",
      });
    }
    if (type !== f.generic) {
      method(m);
      for (const dep of m.imports.keys()) method(modules.get(dep)!);
    }
    for (const [trait, def] of defs) {
      if (!def.items.has(member)) continue;
      if (type === f.generic ? trait !== f.bound : !registry.has(key(trait, type, member)))
        continue;
      const name = trait + "." + member;
      candidates.push({
        name,
        target: key(trait, type, member),
        mode: "read",
        kind: "requirement",
      });
    }
    if (!candidates.length) fail("unknown_method", at, type + "." + member);
    if (candidates.length > 1)
      fail(
        "ambiguous_method",
        at,
        candidates
          .map((c) => c.name + "(" + c.mode + " " + receiver + (e.args!.length ? ", …" : "") + ")")
          .sort()
          .join(" | "),
      );
    const { name, target, mode, kind } = candidates[0];
    if (mode !== (e.receiver ?? "read"))
      fail(
        "receiver_mode",
        at,
        target +
          " requires " +
          (mode === "read" ? "read" : "explicit " + mode) +
          ", got " +
          (e.receiver ?? "implicit read"),
      );
    bindings.push({ at, implicit: !e.receiver, receiver, type, member, mode, target, kind });
    return {
      at,
      name,
      args: [{ at, name: mode, op: mode, args: [e.base ?? { at, name: receiver }] }, ...e.args],
    };
  }
  function infer(e: Expr, want = "", inspect = false): string {
    const fact: Fact = { type: "" };
    facts.set(e, fact);
    const call = lower(e);
    if (call !== e) fact.lowered = call;
    fact.type = resolve(call, want, inspect, fact);
    return fact.type;
  }
  function resolve(e: Expr, want: string, inspect: boolean, fact: Fact): string {
    const { name, at, op } = e;
    let args = e.args ?? [];
    if (op === "panic") {
      panicSites.push(at);
      for (const t of active) t.path.push("panic");
      end(at);
      return "Nothing";
    }
    if (op === "recover") {
      const { binding, type } = e.handler!;
      if (data.get(type)?.kind !== "enum") fail("error_type", at, type);
      catches.push({ at, ...declared(type) });
      const h = { at, type, paths: [] as Trace[] };
      handlers.push(h);
      const out = infer(args[0], want);
      handlers.pop();
      if (!h.paths.length) fail("unused_catch", at, "no ? routes " + type + " here");
      const success = active,
        outer = env;
      active = h.paths;
      env = new Map(outer);
      bind(binding, type, at);
      const fallback = infer(args[1], out === "Nothing" ? want : out);
      if (out !== "Nothing" && fallback !== "Nothing" && fallback !== out)
        fail("type", args[1].at, "expected " + out + ", got " + fallback);
      env = outer;
      active = success.concat(active);
      budget(active.length, at);
      return out === "Nothing" ? fallback : out;
    }
    if (op === "try" || op === "?") {
      const type = infer(args[0], "", true),
        v = variants(type);
      const result = variants(f.out);
      const handler = op === "?" && v.err ? handlers.findLast((h) => h.type === v.err) : undefined;
      if (!handler && op === "?" && v.err && result.err && v.err !== result.err) {
        const rule = rules.get(v.err + ":" + result.err);
        if (rule) {
          fact.conversion = rule;
          conversions.add(rule);
        }
      }
      if (
        !handler &&
        !fact.conversion &&
        !((v.ok && v.err === result.err) || (v.some && result.some))
      )
        fail("propagation", at, type + " -> " + f.out);
      budget(active.length * 2, at);
      const pass = fork(v.ok ? "ok" : "some");
      active = fork(v.ok ? "err" : "none");
      fact.failure = { type: v.err ?? "none", destination: handler?.at ?? "return" };
      routes.push({
        at,
        operator: op,
        ...fact.failure,
        ...(fact.conversion ? { convertTo: fact.conversion.to } : {}),
      });
      if (handler) {
        for (const t of active) t.path.push("catch." + handler.type);
        handler.paths.push(...active);
      } else end(at);
      active = pass;
      return v.ok || v.some;
    }
    if (op) {
      if (args.length !== 2) fail("mode", at, op);
      if (comparisons.full && comparisons.operators.includes(op)) {
        const left = infer(args[0]);
        if (left !== "U64" && !(left === "Bool" && !comparisons.order.includes(op)))
          fail("type", at, "invalid comparison operand");
        expect(args[1], left);
        return "Bool";
      }
      expect(args[0], "U64");
      expect(args[1], "U64");
      return op === "==" || op === "<" ? "Bool" : "U64";
    }
    if (name === "true" || name === "false") return "Bool";
    if (/^\d/.test(name)) {
      if (BigInt(name) > 18446744073709551615n) fail("range", at, name);
      return "U64";
    }
    if (name.startsWith('"')) return "String";
    if (["ok", "err", "some", "none"].includes(name)) {
      const target = variants(want)[name];
      if (!target || args.length !== (name === "none" ? 0 : 1))
        fail("constructor", at, name + " for " + want);
      if (name === "err" && args.length) {
        const code = key("Error", target, "code");
        if (registry.has(code)) uses.add(code);
        const actual = infer(args[0], target, true);
        if (actual !== target) fail("type", args[0].at, "expected " + target + ", got " + actual);
      } else if (args.length) expect(args[0], target);
      return want;
    }
    const [base, field] = name.split(".");
    if (e.args && field && defs.has(base) && /^[a-z]/.test(field)) {
      const receiver = args[0];
      if (args.length !== 1 || receiver.op !== "read")
        fail("protocol_receiver", at, name + " expects read place");
      const place = receiver.args![0];
      if (policy === "concise" && (place.args || place.op)) {
        const type = tempType(place),
          id = key(base, type, field);
        const w = registry.get(id) ?? fail("missing_impl", at, id);
        fact.witness = w;
        uses.add(id);
        facts.set(receiver, { type, temporary: "record" });
        return w.type;
      }
      if (place.op || place.args) fail("place", place.at, place.name);
      const x = local(place.name, place.at);
      const id = key(base, x.type, field);
      if (f.bound && x.type === f.generic) {
        const result = defs.get(base)!.items.get(field);
        if (f.bound !== base || !result) fail("unbound_member", at, id);
        fact.abstractMember = field;
        uses.add(id);
        emit("read " + x.slot, at);
        return result;
      }
      const witness = registry.get(id) ?? fail("missing_impl", at, id);
      uses.add(id);
      fact.witness = witness;
      facts.set(receiver, { type: x.type });
      facts.set(place, { type: x.type });
      emit("read " + x.slot, at);
      return witness.type;
    }
    if (/^[A-Z]/.test(base)) {
      const d = data.get(base) ?? fail("unknown_type", at, base);
      if (d.payloads) {
        const p = d.payloads.get(field) ?? fail("variant", at, name);
        if (!inspect || want !== base) fail("payload_position", at, "use inside err");
        if (args.length !== p.fields.length) fail("arity", at, name);
        fact.payload = p;
        for (const [i, param] of p.fields.entries()) {
          const a = args[i];
          if (param.type === "U64") expect(a, "U64");
          else {
            if (a.op !== "take") fail("mode", a.at, "take");
            facts.set(a, { type: "String" });
            emit("take " + consume(a.args![0]) + " " + fresh(), a.at);
          }
        }
      } else if (d.kind === "enum") {
        if (d.caseFields?.has(field)) {
          if (args.length !== 1) fail("arity", at, name);
          expect(args[0], "U64");
          fact.variant = field;
        } else if (e.args || !d.fields.some((x) => x.name === field)) fail("variant", at, name);
      } else {
        if (field || !e.args || args.length !== d.fields.length) fail("arity", at, name);
        fact.fields = d.fields.map((x) => x.name);
        for (const a of args) expect(a, "U64");
      }
      return base;
    }
    if (!e.args && field) {
      const x = local(base, at),
        d = data.get(x.type);
      if (
        d?.payloads &&
        !d.members &&
        [...d.payloads.values()].every((p) =>
          p.fields.some((x) => x.name === field && x.type === "U64"),
        )
      ) {
        fact.projection = field;
      } else if (d?.kind !== "struct" || !d.fields.some((y) => y.name === field))
        fail("field", at, name);
      emit("read " + x.slot, at);
      return "U64";
    }
    if (!e.args) {
      const x = local(name, at);
      if (
        (f.bound && x.type === f.generic) ||
        x.type === "String" ||
        (!inspect && !["Bool", "U64", "Code", f.generic].includes(x.type))
      )
        fail("explicit_access", at, name);
      if (linear(x.type)) {
        fact.transfer = true;
        emit("take " + x.slot + " " + fresh(), at);
      } else emit("read " + x.slot, at);
      return x.type;
    }
    const parts = name.split("."),
      dep = parts.length === 2 ? parts[0] : m.name;
    if (parts.length === 2 && !m.imports.has(dep)) fail("import", at, dep);
    const g = modules.get(dep)?.functions.get(parts.at(-1)!) ?? fail("unknown", at, name);
    fact.target = dep + "." + g.name;
    calls.add(fact.target);
    if (m.name !== dep && !g.pub) fail("private", at, name);
    const unit = modules.get(dep)!;
    const resultType = localType(unit, g.out);
    for (const t of g.out.match(/[A-Z]\w*/g) ?? []) {
      if (resultType !== g.out) continue;
      // Wrapped results still require their constituents to resolve by name.
      if (t !== g.out && localType(unit, t) !== t) fail("import", at, t);
      if (
        !(policy === "concise" && g.out === "String") &&
        !["Result", "Bool", "U64", "Code", "Unit", "T"].includes(t) &&
        !data.has(t)
      )
        fail("import", at, t);
    }
    if (g.params.length !== args.length) fail("arity", at, name);
    if (policy === "concise") {
      // The target is already fixed. No conversion ever synthesizes edit or take.
      const normalized = args.map((a, index) => {
        const mode = g.params[index].mode;
        if (mode === "copy") return a;
        const omitted = mode === "read" && !["read", "edit", "take"].includes(a.op ?? "");
        const value = omitted ? a : a.args?.[0];
        // Receiver zero already has a source binding, with the original marker.
        if (index === 0 && fact.lowered) return a;
        const temporary = !!(value?.args || value?.op || value?.name.startsWith('"'));
        accesses.push({
          at: a.at,
          target: fact.target!,
          index,
          mode,
          implicit: omitted,
          temporary,
          place: temporary ? undefined : value?.name,
        });
        return omitted ? { name: "read", at: a.at, op: "read", args: [a] } : a;
      });
      fact.lowered = { ...e, args: normalized };
      args = normalized;
    }
    if (g.bound) {
      const arg = args[0];
      if (arg.op !== "read") fail("mode", arg.at, "read");
      const place = arg.args![0];
      const temp = policy === "concise" && (place.args || place.op);
      if (!temp && (place.args || place.op)) fail("place", place.at, place.name);
      const x = temp ? { type: tempType(place), slot: "" } : local(place.name, place.at);
      const table = new Map<string, Witness>();
      for (const member of requirements(modules.get(dep)!, modules).get(g.bound)!.items.keys()) {
        const id = key(g.bound, x.type, member);
        const implementation = registry.get(id) ?? fail("missing_impl", arg.at, id);
        table.set(member, implementation);
        uses.add(id);
      }
      if (temp) facts.set(arg, { type: x.type, temporary: "record" });
      else {
        emit("read " + x.slot, place.at);
        facts.set(arg, { type: x.type, borrow: true });
        facts.set(place, { type: x.type });
      }
      fact.argumentTable = table;
      return g.out;
    }
    let generic = "";
    const loans: string[] = [];
    for (const [i, a] of args.entries()) {
      const p = g.params[i];
      if (p.mode === "copy") {
        if (p.type === g.generic) {
          const t = infer(a);
          if (t !== "U64" && t !== "Bool" && t !== f.generic) fail("copy_bound", a.at, t);
          if (generic && generic !== t) fail("type", a.at, t);
          generic = t;
        } else expect(a, p.type);
      } else {
        if (a.op !== p.mode) fail("mode", a.at, p.mode);
        const place = a.args![0];
        if (policy === "concise" && (place.args || place.op || place.name.startsWith('"'))) {
          if (p.mode === "edit") fail("temporary_edit", a.at, "bind a var first");
          const type = tempType(place);
          if (type !== localType(unit, p.type)) fail("type", place.at, p.type);
          facts.set(a, { type, temporary: type === "String" ? "resource" : "record" });
          continue;
        }
        if (place.args || place.op) fail("place", place.at, place.name);
        const x = local(place.name, place.at);
        if (x.type !== localType(unit, p.type)) fail("type", a.at, p.type);
        facts.set(a, { type: x.type, borrow: x.type !== "String" });
        facts.set(place, { type: x.type });
        if (p.mode === "take") emit("take " + consume(place) + " " + fresh(), a.at);
        else {
          const loan = fresh();
          emit("loan " + loan + " " + p.mode + " " + x.slot, a.at);
          loans.push(loan);
        }
      }
    }
    for (const l of loans) emit("use " + l, at);
    return g.out === g.generic ? generic : resultType;
  }
  function block(stmts: Stmt[]) {
    for (const s of stmts) {
      const { at, kind, value: e, name = "" } = s;
      if (!active.length) fail("unreachable", at, kind);
      if (kind === "return") {
        if (policy === "concise" && f.out === "String" && e.op === "take") {
          facts.set(e, { type: "String" });
          emit("take " + consume(e.args![0]) + " " + fresh(), e.at);
        } else expect(e, f.out);
        end(at);
      } else if (kind === "val" || kind === "var") {
        if (e.op === "take") {
          if (kind === "var") fail("move_target", at, name);
          facts.set(e, { type: "String" });
          bind(name, "String", at, false, true, consume(e.args![0]));
        } else {
          bind(name, infer(e), at, kind === "var");
          if (e.name?.startsWith('"')) literalSlots.push({ slot: env.get(name)!.slot, at: e.at });
        }
      } else if (kind === "field_write") {
        const [base, field] = name.split("."),
          x = local(base, at),
          d = data.get(x.type);
        if (!x.mutable || d?.kind !== "struct" || !d.fields.some((y) => y.name === field))
          fail("assignment", at, name);
        expect(e, "U64");
        emit("write " + x.slot, at);
      } else if (kind === "assign") {
        const x = local(name, at);
        if (!x.mutable || x.type === "String" || (data.get(x.type)?.kind === "struct" && !x.owned))
          fail("assignment", at, name);
        expect(e, x.type);
        emit("write " + x.slot, at);
      } else if (kind === "call") {
        if (e.op !== "panic" && (!e.args || e.op)) fail("statement", at, e.name);
        expect(e, "Unit");
      } else {
        const arms = s.arms!,
          subject = kind === "match" ? infer(e, "", true) : "";
        const d = data.get(subject);
        const v: Record<string, string> =
          kind !== "match"
            ? { yes: "Unit", no: "Unit" }
            : d?.caseFields
              ? Object.fromEntries(
                  d.fields.map((f) => [f.name, d.caseFields!.has(f.name) ? "U64" : "Unit"]),
                )
              : variants(subject);
        if (kind === "while") for (const t of active) t.starts.push(t.ops.length);
        if (kind !== "match") expect(e, "Bool");

        if (
          !arms.length ||
          arms.length !== Object.keys(v).length ||
          new Set(arms.map((a) => a.tag)).size !== arms.length ||
          arms.some((a) => !Object.hasOwn(v, a.tag))
        )
          fail("coverage", at, "expected " + Object.keys(v).join(", "));
        if (d?.caseFields)
          for (const a of arms)
            if (!!a.binding !== d.caseFields.has(a.tag)) fail("pattern_arity", a.at, a.tag);
        budget(active.length * arms.length, at);
        const outer = env,
          branches = arms.map((a) => fork(kind + "." + a.tag)),
          join: Trace[] = [];
        for (const [i, a] of arms.entries()) {
          env = new Map(outer);
          active = branches[i];
          if (a.binding) bind(a.binding, v[a.tag], a.at);

          block(a.body);
          if (kind === "while" && a.tag === "yes") {
            // Only continuing paths reach the back edge. An outer owner cannot be replenished yet.
            const owners = new Set(
              [...outer.values()]
                .filter((x) => x.owned && (x.type === "String" || linear(x.type)))
                .map((x) => x.slot),
            );
            for (const t of active) {
              for (let j = t.starts.at(-1)!; j < t.ops.length; j++) {
                const [cmd, source] = t.ops[j].split(" ");
                if (cmd === "take" && owners.has(source))
                  fail("loop_move", t.sites[j], source + " moved before next iteration");
              }
            }
          }
          if (kind === "while") for (const t of active) t.starts.pop();
          join.push(...active);
        }
        env = outer;
        active = join;
        budget(active.length, at);
      }
    }
  }
  block(f.block);
  if (active.length && f.out !== "Unit") fail("missing_return", f.at, f.name);
  end(f.at);
  const traces = finished.map(({ ops, sites, path }) => {
    const t = check(ops).traces[0];
    if ("code" in t && t.code)
      fail(t.code, sites[t.at! - 1], t.operation + " via " + path.join("/"));
    return { path, ...t };
  });
  for (const lit of literalSlots) {
    const used = finished.some((t) =>
      t.ops.some(
        (op) =>
          !op.startsWith("let ") && !op.startsWith("var ") && op.split(" ").includes(lit.slot),
      ),
    );
    if (!used) fail("profile", lit.at, "literal requires a target type");
  }
  const error = variants(f.out).err;
  return {
    traces,
    routes,
    bindings,
    ...(policy === "concise" ? { accesses } : {}),
    protocolUses: [...uses],
    errorContract: error ? declared(error) : null,
    catches,
    panicSites,
    calls: [...calls],
    conversions: [...conversions],
  };
}
export function compile(
  files: Record<string, string>,
  policy: ReceiverPolicy = "default-read",
  parsed?: ReadonlyMap<string, Module>,
) {
  const plan: Plan = { registry: new Map(), functions: new Map(), facts: new Map() };
  const modules = new Map<string, Module>(),
    reports = [];
  let file = "";
  try {
    for (file of Object.keys(files)) {
      const m = parsed?.get(file) ?? readModule(files[file]);
      if (modules.has(m.name)) fail("duplicate", 0, m.name);
      modules.set(m.name, m);
    }
    const units = [...modules.values()];
    const scopes = new Map<Module, Module["data"]>();
    const codes = new Set<string>();
    const protocolNames = new Set([
      "Copy",
      "Code",
      "T",
      "Nothing",
      "Unit",
      "U64",
      "Bool",
      "Result",
      "String",
    ]);
    for (const [i, m] of units.entries()) {
      file = Object.keys(files)[i];
      for (const [name, def] of m.protocols) {
        if (protocolNames.has(name)) fail("ambiguous_protocol", def.at, name);
        protocolNames.add(name);
      }
    }
    const owners = new Map<object, string>();
    const duplicates = new Set<string>();
    const names = new Map<string, string>();
    const links = new Map<Module, Map<string, Conversion>>();
    for (const [i, m] of units.entries()) {
      file = Object.keys(files)[i];
      for (const d of m.data.values()) {
        const previous = names.get(d.name);
        if (previous && (previous !== "struct" || d.kind !== "struct"))
          fail("ambiguous", d.at, d.name);
        if (previous) duplicates.add(d.name);
        owners.set(d, m.name);
        names.set(d.name, d.kind);
        if (protocolNames.has(d.name)) fail("reserved_type", d.at, d.name);
      }
    }
    for (const [i, m] of units.entries()) {
      file = Object.keys(files)[i];
      const data = visible(m, modules);
      scopes.set(m, data);
      for (const [target, at] of m.extensions) {
        const [dep, name] = target.split("."),
          g = modules.get(dep)!.functions.get(name);
        if (!g?.pub || g.generic || g.params[0]?.name !== "self" || g.params[0].mode === "copy")
          fail("extension_import", at, target);
      }
      linkProtocols(m, requirements(m, modules), plan.registry, codes, duplicates);
      links.set(m, linkGroups(m, data));
      const header = [...data.values()].map((d) => d.source).join("\n") + "\n";
      for (const d of m.data.values()) {
        try {
          verifyInterface(d.source, "typed");
        } catch (e) {
          if (e instanceof Fault) fail(e.code, d.at + e.at, e.message);
          throw e;
        }
      }
      for (const f of m.functions.values()) {
        if (f.bound) {
          if (!requirements(m, modules).has(f.bound)) fail("unknown_protocol", f.at, f.bound);
          if (
            f.generic !== "T" ||
            f.params.length !== 1 ||
            f.params[0].mode !== "read" ||
            f.params[0].type !== "T" ||
            !["U64", "Code"].includes(f.out)
          )
            fail("protocol_signature", f.at, "expected one read T parameter and a scalar result");
          continue;
        }
        try {
          verifyInterface("opaque Code\n" + header + printFn(f, "typed"), "typed");
        } catch (e) {
          if (e instanceof Fault) fail(e.code, f.at, e.message);
          throw e;
        }
        if (f.generic && (f.generic !== "T" || !f.params.some((p) => p.type === "T")))
          fail("generic", f.at, f.name);
        if (f.generic && f.out !== "T" && /\bT\b/.test(f.out)) fail("generic", f.at, f.out);
        const value = variants(f.out).ok ?? f.out;
        if (data.get(variants(f.out).err)?.caseFields?.size)
          fail("tagged_error", f.at, "use error for owned failure payloads");
        const resultData = data.get(value.replace(/\?$/, ""));
        if (resultData?.payloads || resultData?.members)
          fail("payload_position", f.at, "only in Result error position");
        if (
          !(policy === "concise" && f.out === "String") &&
          !["Unit", "U64", "Bool", "Code", f.generic].includes(value.replace(/\?$/, "")) &&
          !data.has(value.replace(/\?$/, ""))
        )
          fail("type", f.at, f.out);
        for (const p of f.params)
          if (
            p.mode === "copy"
              ? !["U64", "Bool", f.generic].includes(p.type)
              : p.type !== "String" &&
                !(data.get(p.type)?.kind === "struct" && (p.mode === "read" || p.mode === "edit"))
          )
            fail("parameter", p.at, p.name);
      }
    }
    for (const [i, m] of units.entries()) {
      file = Object.keys(files)[i];
      linkMaps(m, scopes.get(m)!, links.get(m)!);
      for (const f of m.functions.values()) {
        const fn = m.name + "." + f.name;
        plan.functions.set(fn, { file, fn: f });
        reports.push({
          fn,
          file,
          ...procedure(m, f, modules, scopes, owners, duplicates, plan.facts, links.get(m)!, plan.registry, policy),
        });
      }
    }
    // Propagate only explicit panic sites, including through recursive components.
    const callers = new Map<string, string[]>();
    const sources = new Map<string, Set<string>>();
    for (const r of reports) {
      sources.set(r.fn, new Set());
      for (const callee of r.calls) {
        if (!callers.has(callee)) callers.set(callee, []);
        callers.get(callee)!.push(r.fn);
      }
    }
    for (const origin of reports) {
      if (!origin.panicSites.length) continue;
      const pending = [origin.fn];
      while (pending.length) {
        const fn = pending.pop()!;
        const seen = sources.get(fn)!;
        if (seen.has(origin.fn)) continue;
        seen.add(origin.fn);
        for (const caller of callers.get(fn) ?? []) pending.push(caller);
      }
    }
    return {
      accepted: true as const,
      reports: reports.map((r) => ({ ...r, panicSources: [...sources.get(r.fn)!].sort() })),
      plan,
    };
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    return { accepted: false as const, error: { file, ...e.report(files[file]) } };
  }
}
export function analyze(files: Record<string, string>, policy: ReceiverPolicy = "default-read") {
  const result = compile(files, policy);
  return result.accepted
    ? { accepted: true, reports: result.reports, witnesses: [...result.plan.registry.values()] }
    : result;
}
if (import.meta.main) {
  const files: Record<string, string> = Object.create(null);
  const args = Bun.argv.slice(2);
  const policy =
    args[0] === "--explicit" ? "explicit" : args[0] === "--concise" ? "concise" : "default-read";
  if (policy !== "default-read") args.shift();
  for (const file of args) files[file] = await Bun.file(file).text();
  if (!Object.keys(files).length) throw Error("supply module files");
  const result = analyze(files, policy);
  console.log(JSON.stringify(result, null, 2));
  if (!result.accepted) process.exitCode = 1;
}
