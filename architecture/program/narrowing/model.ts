import { type Module, readModule, type Stmt, type Expr, type Arm } from "../parse";
import { Fault } from "../../syntax/parse";
import { build } from "../views/model";
import { bad, none } from "../optional/types";
import { check } from "../../core/check";

export const parseApp = (src: string) => readModule(src, false, false, false, false, true);
export type Input = { tag: string; payload?: bigint };
type Field = { byte: (n: bigint) => bigint };
type Data = {
  scalarCalls?: string[];
  buffers?: Map<string, Uint8Array>;
  temps?: Map<number, bigint>;
  fields?: Record<string, Field>;
  payload?: bigint;
};
type Scalar = (d: Data) => bigint;
type Kind =
  | "owner"
  | "bool"
  | "result"
  | "optional"
  | "pair"
  | "enum"
  | "error"
  | "scalar"
  | "projection";
type Binding = { key?: string; kind: Kind; read?: Scalar };
type Plan = {
  steps: ((d: Data, release: (n: string) => void) => void)[];
  variant: string;
  ops: string[];
  events: string[];
  read: Scalar;
};
function fail(code: string, at: number, msg: string): never {
  throw new Fault(code, at, msg);
}
const plain = (e: Expr) => !e.args && !e.op && !e.base && !e.receiver;
const scalar = (read: Scalar): Binding => ({ kind: "scalar", read });
const limit = (1n << 64n) - 1n;
function patterns(arms: Arm[], expected: Map<string, Kind | undefined>, at: number) {
  const seen = new Set<string>(),
    issues: string[] = [];
  for (const a of arms) {
    if (seen.has(a.tag)) issues.push("duplicate " + a.tag);
    if (!expected.has(a.tag)) issues.push("unknown " + a.tag);
    else if (Boolean(a.binding) !== Boolean(expected.get(a.tag)))
      issues.push("wrong payload " + a.tag);
    seen.add(a.tag);
  }
  for (const key of expected.keys()) if (!seen.has(key)) issues.push("missing " + key);
  if (issues.length) fail("coverage", at, issues.join(", "));
}
export type Links = {
  module: Module;
  fn: string;
  views?: Extract<ReturnType<typeof build>, { accepted: true }>;
  resolve: (id: string, arity: number, at: number) => (args: bigint[]) => bigint;
};
export function compile(
  files: { app: string; lib?: string },
  destructure = true,
  parsed?: ReadonlyMap<string, Module>,
  links?: Links,
) {
  try {
    const m =
        links?.module ??
        parsed?.get("app") ??
        (destructure
          ? readModule(files.app, false, false, true, false, true)
          : parseApp(files.app)),
      fn = m.functions.get(links?.fn ?? "run");
    if (
      (!links && (m.name !== "app" || !fn?.pub)) ||
      !fn ||
      fn.out !== "U64" ||
      fn.generic ||
      (!links && m.functions.size !== 1) ||
      m.protocols.size ||
      m.implementations.length ||
      m.mappings.length ||
      m.extensions.size
    )
      fail("profile", 0, "expected a scalar branch function returning U64");
    const params = fn.params.map((p) => p.name);
    if (new Set(params).size !== params.length || fn.params.some((p) => p.mode !== "copy"))
      fail("signature", fn.at, "invalid parameters");
    const enumeration = fn.params.length === 1 ? m.data.get(fn.params[0].type) : undefined;
    const owners = new Map<string, string>();
    const initial = new Map<string, Binding>();
    let body = fn.block,
      query = "",
      mode: Kind = "enum",
      variants: string[] = [];
    const roots = new Map<string, string[]>(),
      cases = new Map<string, Kind | undefined>();
    let evaluate: (args: (boolean | Input)[]) => { variant: string; data: Data; calls: number };
    if (enumeration) {
      if (
        m.imports.size ||
        m.data.size !== 1 ||
        enumeration.kind !== "enum" ||
        !enumeration.fields.length
      )
        fail("profile", 0, "expected one closed enum");
      for (const f of enumeration.fields) {
        if (cases.has(f.name)) fail("duplicate", f.at, f.name);
        cases.set(f.name, enumeration.caseFields?.has(f.name) ? "scalar" : undefined);
      }
      variants = [...cases.keys()];
      query = params[0];
      initial.set(query, { kind: "enum" });
      evaluate = (args) => {
        const v = args[0];
        if (
          args.length !== 1 ||
          !v ||
          typeof v !== "object" ||
          !cases.has(v.tag) ||
          Boolean(cases.get(v.tag)) !== (v.payload !== undefined) ||
          (v.payload !== undefined &&
            (typeof v.payload !== "bigint" || v.payload < 0n || v.payload > limit))
        )
          throw Error("invalid enum input");
        return { variant: v.tag, data: { payload: v.payload }, calls: 0 };
      };
    } else {
      if (m.data.size || fn.params.some((p) => p.type !== "Bool"))
        fail("profile", fn.at, "expected Bool flags");
      if (!links && (!files.lib || !m.imports.has("lib") || m.imports.size !== 1))
        fail("import", 0, "expected lib and Bool inputs");
      for (const p of params) initial.set(p, { kind: "bool" });
      let i = 0;
      while (
        body[i]?.kind === "val" &&
        plain(body[i].value) &&
        body[i].value.name.startsWith('"')
      ) {
        const s = body[i++],
          name = s.name!;
        if (initial.has(name)) fail("binding", s.at, name);
        initial.set(name, { kind: "owner" });
        owners.set(name, s.value.name.slice(1, -1));
      }
      const bind = body[i];
      if (
        !bind ||
        bind.kind !== "val" ||
        (!links && bind.value.name !== "lib.lookup") ||
        bind.value.op ||
        bind.value.base ||
        bind.value.receiver ||
        !bind.value.args
      )
        fail("stable", bind?.at ?? fn.at, "bind the single lookup to val");
      const target = bind.value.name;
      const [provider, member] = target.split(".");
      if (!member || !m.imports.has(provider)) fail("import", bind.at, provider);
      const source =
        parsed?.get(provider) ??
        (files.lib ? readModule(files.lib, true, true, true, true) : undefined);
      const declaration = source?.functions.get(member);
      if (!declaration) fail("unknown", bind.at, target);
      if (!declaration.pub) fail("private", bind.at, target);
      const lib = links
        ? links.views
        : build({ lib: files.lib! }, parsed ? "unified" : "optional", parsed);
      if (!lib) fail("profile", bind.at, "expected a borrowed query");
      if (!lib.accepted) return { accepted: false as const, error: lib.error };
      const api = lib.summaries.find((s) => s.fn === target);
      const shape = lib.describe(target);
      if (shape?.recordParams) fail("profile", bind.at, "branch queries with record parameters");
      if (!api?.fields || !shape?.nullable)
        fail("api", bind.at, "expected optional record or Result of optional record");
      mode = shape.fallible ? "result" : "optional";
      variants = mode === "result" ? ["some", "none", "err"] : ["some", "none"];
      const args = bind.value.args;
      if (args.length !== api.params.length) fail("arity", bind.at, target);
      args.forEach((a, j) => {
        const expected =
          api.params[j] === "Bytes" ? "owner" : api.params[j] === "Bool" ? "bool" : undefined;
        if (!expected || !plain(a) || initial.get(a.name)?.kind !== expected)
          fail("argument", a.at, a.name);
      });
      query = bind.name!;
      if (initial.has(query)) fail("binding", bind.at, query);
      initial.set(query, { kind: mode });
      for (const [k, positions] of Object.entries(api.fields))
        roots.set(k, [...new Set(positions.map((j) => args[j].name))]);
      body = body.slice(i + 1);
      evaluate = (inputs) => {
        if (inputs.length !== params.length || inputs.some((x) => typeof x !== "boolean"))
          throw Error("expected Bool inputs");
        const buffers = new Map(
          [...owners].map(([n, text]) => [n, new TextEncoder().encode(text)]),
        );
        const r = lib.invoke(
          target,
          args.map((a) => buffers.get(a.name) ?? (inputs[params.indexOf(a.name)] as boolean)),
        );
        const variant = r.value === bad ? "err" : r.value === none ? "none" : "some";
        return {
          variant,
          data: {
            buffers,
            fields: variant === "some" ? (r.value as Record<string, Field>) : undefined,
          },
          calls: r.stats.calls,
        };
      };
    }
    // One stable observation. Check every possible tag, including outcomes absent in test data.
    const plans = new Map<string, Plan>();
    for (const variant of variants) {
      const env = new Map(initial),
        ops: string[] = [],
        sites: number[] = [];
      function emit(op: string, at: number) {
        ops.push(op);
        sites.push(at);
      }
      for (const name of owners.keys()) emit("let " + name + " resource", fn.at);
      if (!enumeration && variant === "some")
        for (const [k, rs] of roots)
          emit("loan " + query + "." + k + " read " + rs.join("|"), fn.at);
      const steps: Plan["steps"] = [];
      function save(read: Scalar) {
        const slot = steps.length;
        steps.push((d) => {
          d.temps!.set(slot, read(d));
        });
        return scalar((d) => d.temps!.get(slot)!);
      }
      let handled = false;
      function declare(n: string, v: Binding, at: number) {
        if (env.has(n)) fail("binding", at, n);
        env.set(n, v);
      }
      function value(e: Expr): Scalar {
        if (plain(e)) {
          if (/^\d+$/.test(e.name)) {
            const n = BigInt(e.name);
            if (n > limit) fail("range", e.at, e.name);
            return () => n;
          }
          const val = env.get(e.name);
          if (val?.kind === "scalar") return val.read!;
        }
        if (e.name === "byte" && !e.op && !e.receiver && !e.base && e.args?.length === 2) {
          const [field, index] = e.args;
          const [local, key] = field.name.split(".");
          const projected = env.get(local);
          if (plain(field) && !key && projected?.kind === "projection") {
            const selected = projected.key!;
            emit("use " + query + "." + selected, field.at);
            const idx = value(index);
            return (d) => d.fields![selected].byte(idx(d));
          }
          if (plain(field) && !key && env.get(local)?.kind === "owner") {
            emit("read " + local, field.at);
            const idx = value(index);
            return (d) => {
              const b = d.buffers!.get(local)!,
                i = idx(d);
              if (i >= BigInt(b.length)) throw Error("bounds");
              return BigInt(b[Number(i)]);
            };
          }
          if (!plain(field) || !roots.has(key) || env.get(local)?.kind !== "pair")
            fail("missing_fact", field.at, "expected present stable record for " + field.name);
          emit("use " + query + "." + key, field.at);
          const idx = value(index);
          return (d) => d.fields![key].byte(idx(d));
        }
        if (links && e.args && !e.op && !e.base && !e.receiver && e.name.includes(".")) {
          const call = links.resolve(e.name, e.args.length, e.at);
          const args = e.args.map(value);
          return (d) => {
            const values = args.map((read) => read(d));
            d.scalarCalls!.push(e.name);
            return call(values);
          };
        }
        fail("scalar", e.at, "expected a U64 value");
      }
      function block(stmts: Stmt[]): Scalar | undefined {
        for (const [i, s] of stmts.entries()) {
          const e = s.value,
            at = s.at;
          let result: Scalar | undefined;
          if (s.kind === "return") result = value(e);
          else if (destructure && s.kind === "val" && plain(e) && e.name.includes(".")) {
            // A projection aliases the original loan. Its last use still protects the owner.
            const [binding, key] = e.name.split(".");
            if (env.get(binding)?.kind !== "pair" || !roots.has(key))
              fail("missing_fact", at, e.name);
            emit("use " + query + "." + key, at);
            declare(s.name!, { kind: "projection", key }, at);
          } else if (s.kind === "val") declare(s.name!, save(value(e)), at);
          else if (s.kind === "call" && e.name === "release" && !e.op && !e.base && !e.receiver) {
            const take = e.args?.[0],
              place = take?.args?.[0];
            if (
              e.args?.length !== 1 ||
              take?.op !== "take" ||
              !place ||
              !plain(place) ||
              env.get(place.name)?.kind !== "owner"
            )
              fail("not_owned", at, "only take a buffer owner");
            emit("drop " + place.name, at);
            steps.push((_, release) => release(place.name));
          } else if (s.kind === "if") {
            const [left, right] = e.args ?? [];
            if (
              !["==", "!="].includes(e.op ?? "") ||
              !left ||
              !plain(left) ||
              env.get(left.name)?.kind !== "optional" ||
              !right ||
              !plain(right) ||
              right.name !== "none"
            )
              fail("stable", at, "compare a stable optional val with none");
            const present = variant === "some";
            const selected = (e.op === "==") === !present ? 0 : 1;
            const outer = new Map(env);
            if (present) env.set(left.name, { kind: "pair" });
            result = block(s.arms![selected].body);
            for (const key of env.keys()) if (!outer.has(key)) env.delete(key);
            // Facts survive on the continuing path only. The other path is checked independently.
          } else if (s.kind === "match" || s.kind === "match_val") {
            const item = env.get(e.name);
            if (!plain(e) || !item) fail("stable", at, "match a named value");
            let expected: Map<string, Kind | undefined>, tag: string;
            if (item.kind === "enum") {
              expected = cases;
              tag = variant;
            } else if (item.kind === "optional") {
              expected = new Map([
                ["some", "pair"],
                ["none", undefined],
              ]);
              tag = variant;
            } else if (item.kind === "result") {
              expected = new Map([
                ["ok", "optional"],
                ["err", "error"],
              ]);
              tag = variant === "err" ? "err" : "ok";
              handled = true;
            } else fail("scrutinee", at, e.name);
            patterns(s.arms!, expected, at);
            const arm = s.arms!.find((a) => a.tag === tag)!;
            const outer = new Map(env);
            if (arm.binding) {
              const k = expected.get(tag)!;
              declare(
                arm.binding,
                k === "scalar" ? scalar((d) => d.payload!) : { kind: k },
                arm.at,
              );
            }
            const yielded = s.kind === "match_val" ? value(arm.body[0].value) : block(arm.body);
            for (const key of env.keys()) if (!outer.has(key)) env.delete(key);
            if (s.kind === "match_val") declare(s.name!, save(yielded!), at);
            else result = yielded;
          } else fail("profile", at, s.kind);
          if (result) {
            if (s.kind === "return" && i + 1 < stmts.length)
              fail("unreachable", stmts[i + 1].at, "after return");
            return result;
          }
        }
      }
      const read = block(body);
      if (!read) fail("return", fn.at, "missing return on " + variant);
      if (mode === "result" && !handled) fail("unhandled_result", fn.at, query);
      emit("exit", fn.at);
      const trace = check(ops).traces[0];
      if (!trace.ok) fail(trace.code!, sites[trace.at! - 1], variant + " " + JSON.stringify(trace));
      const events = ops
        .filter((x) => x.startsWith("drop "))
        .map((x) => x.replace("drop ", "take "));
      const remaining = [...owners.keys()].reverse().filter((k) => !events.includes("take " + k));
      events.push(...remaining.map((k) => "drop " + k));
      plans.set(variant, { variant, ops, events, read, steps });
    }
    return {
      accepted: true as const,
      traces: [...plans.values()].map(({ read, steps, ...trace }) => trace),
      invoke(...args: (boolean | Input)[]) {
        const { variant, data, calls } = evaluate(args);
        const plan = plans.get(variant)!;
        data.temps = new Map();
        data.scalarCalls = [];
        const events: string[] = [],
          live = new Set(owners.keys());
        for (const step of plan.steps)
          step(data, (name) => {
            if (!live.delete(name)) throw Error("double release");
            data.buffers?.delete(name);
            events.push("take " + name);
          });
        const value = plan.read(data);
        for (const name of [...live].reverse()) events.push("drop " + name);
        if (events.join() !== plan.events.join()) throw Error("cleanup order");
        return {
          variant,
          value,
          calls,
          events,
          ...(links ? { scalarCalls: data.scalarCalls } : {}),
        };
      },
    };
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    return {
      accepted: false as const,
      error: { module: links?.module.name ?? "app", at: e.at, ...e.report(files.app) },
    };
  }
}
