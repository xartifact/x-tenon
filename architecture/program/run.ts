import * as comparisons from "./comparisons";
import { key as witnessKey, select, type Witness } from "./protocol";
import { describe, withContext, type Diagnostic } from "./diagnostic";
import { compile } from "./check";
import { Fault } from "../syntax/parse";
import type { Expr, Stmt, Payload } from "./parse";

class Resource {
  constructor(
    readonly id: number,
    readonly text: string,
  ) {}
}
class Failure {
  constructor(
    readonly variant: string,
    readonly values: Value[],
    readonly diagnostic?: Diagnostic,
    readonly spec?: Payload,
  ) {}
}
type Value =
  | Failure
  | bigint
  | boolean
  | string
  | Resource
  | { tag: string; value?: Value }
  | { fields: Map<string, Value> }
  | null;
type Scope = Map<string, { value: Value; owned: boolean }>;
class Recover {
  constructor(
    readonly boundary: number,
    readonly error: Value,
  ) {}
}
class Return {
  constructor(readonly value: Value) {}
}
function output(value: Value): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Failure) return value.variant;
  if (value instanceof Resource) throw Error("resource escape");
  if ("fields" in value)
    return Object.fromEntries([...value.fields].map(([k, v]) => [k, output(v)]));
  return value.value === undefined
    ? { tag: value.tag }
    : { tag: value.tag, value: output(value.value) };
}
export function run(
  files: Record<string, string>,
  entry = "app.main",
  fuel = 100000,
  diagnose = false,
  policy: import("./check").ReceiverPolicy = "default-read",
) {
  const built = compile(files, policy);
  if (!built.accepted) return { ok: false, phase: "check", error: built.error };
  return execute(built, files, entry, [], fuel, diagnose);
}
// Host experiment only. The hook receives no resource value and cannot
// transfer ownership back to the program.
export type Finalize = (id: number) => "ok" | "failed";
type CleanupIssue = { code: "cleanup_failed" | "cleanup_threw"; id: number };

// Keep compiled bindings and witnesses across scalar calls from a branch plan.
export function execute(
  built: Extract<ReturnType<typeof compile>, { accepted: true }>,
  files: Record<string, string>,
  entry: string,
  inputs: bigint[],
  fuel = 100000,
  diagnose = false,
  finalize?: Finalize,
) {
  const { functions, facts, registry } = built.plan;
  function errorCode(variant: string) {
    const [type, tag] = variant.split(".");
    const witness = registry.get(witnessKey("Error", type, "code"));
    if (witness) return select(witness, tag, () => undefined) as string;
  }
  const conversions: { fn: string; at: number; source: string; target: string }[] = [];
  const events: { action: string; fn: string; id: number; place: string }[] = [];
  const live = new Set<Resource>();
  let serial = 0,
    steps = 0,
    iterations = 0,
    location = { file: "", at: 0 };
  const start = functions.get(entry);
  if (start?.fn.out === "String")
    return {
      ok: false,
      phase: "entry",
      error: { code: "resource_entry", message: "entry must consume its result" },
    };
  if (
    !start ||
    start.fn.params.length !== inputs.length ||
    start.fn.params.some(
      (p, i) =>
        p.type !== "U64" ||
        p.mode !== "copy" ||
        typeof inputs[i] !== "bigint" ||
        inputs[i] < 0n ||
        inputs[i] > 0xffffffffffffffffn,
    )
  )
    return {
      ok: false,
      phase: "entry",
      error: { code: "entry", message: "expected a qualified zero-argument function", entry },
    };
  const tick = (file: string, at: number) => {
    location = { file, at };
    if (++steps > fuel) throw new Fault("fuel", at, "execution step limit");
  };
  let issues: CleanupIssue[] | undefined;
  let omitted = 0;
  function finish(id: number) {
    let code: CleanupIssue["code"];
    try {
      if (finalize!(id) === "ok") return;
      code = "cleanup_failed";
    } catch {
      // Never export host exception text, and keep draining the scope.
      code = "cleanup_threw";
    }
    issues ??= [];
    if (issues.length < 4) issues.push({ code, id });
    else omitted++;
  }
  function release(v: Value, fn: string, place: string) {
    if (v instanceof Resource) {
      if (!live.delete(v)) throw Error("duplicate release");
      events.push({ action: "drop", fn, id: v.id, place });
      if (finalize) finish(v.id);
    } else if (v instanceof Failure) {
      for (let i = v.values.length - 1; i >= 0; i--) release(v.values[i], fn, place);
    } else if (v && typeof v === "object" && "tag" in v && v.tag === "err" && v.value !== undefined)
      release(v.value, fn, place);
  }
  function invoke(key: string, args: Value[], depth: number, table?: Map<string, Witness>): Value {
    const { fn, file } = functions.get(key)!;
    const scopes: Scope[] = [new Map()];
    const record = (action: string, r: Resource, place: string) =>
      events.push({ action, fn: key, id: r.id, place });
    function close() {
      for (const [name, b] of [...scopes.pop()!].reverse())
        if (b.owned) release(b.value, key, name);
    }
    function bind(name: string, value: Value, owned = true) {
      scopes.at(-1)!.set(name, { value, owned });
      if (owned && value instanceof Resource) record("own", value, name);
    }
    function slot(name: string) {
      for (let i = scopes.length - 1; i >= 0; i--) {
        const b = scopes[i].get(name);
        if (b) return b;
      }
      throw Error("unresolved local " + name);
    }
    function evaluate(e: Expr): Value {
      tick(file, e.at);
      const fact = facts.get(e)!;
      const { name, op, args = [] } = fact.lowered ?? e;
      if (fact.temporary) {
        const value = evaluate(args[0]);
        if (value instanceof Resource) record(op!, value, "temporary");
        return value;
      }
      if (fact.borrow) return slot(args[0].name).value;
      const witness = fact.abstractMember ? table!.get(fact.abstractMember) : fact.witness;
      if (witness) {
        const obj = facts.get(args[0])?.temporary
          ? evaluate(args[0])
          : slot(args[0].args![0].name).value;
        const tag =
          obj instanceof Failure
            ? obj.variant.split(".")[1]
            : typeof obj === "string"
              ? obj.split(".")[1]
              : obj && typeof obj === "object" && "tag" in obj
                ? obj.tag
                : "*";
        return select(witness, tag, (field) => {
          if (obj instanceof Failure)
            return obj.values[obj.spec!.fields.findIndex((p) => p.name === field)];
          if (obj && typeof obj === "object" && "fields" in obj) return obj.fields.get(field);
          if (obj && typeof obj === "object" && "tag" in obj) return obj.value;
          throw Error("invalid projection");
        }) as Value;
      }
      if (fact.variant) return { tag: fact.variant, value: evaluate(args[0]) };
      if (op === "panic") throw new Fault("panic", e.at, name);
      if (op === "recover") {
        try {
          return evaluate(args[0]);
        } catch (signal) {
          if (!(signal instanceof Recover) || signal.boundary !== e.at) throw signal;
          scopes.push(new Map());
          try {
            bind(e.handler!.binding, signal.error);
            return evaluate(args[1]);
          } finally {
            close();
          }
        }
      }
      if (op === "try" || op === "?") {
        const v = evaluate(args[0]) as { tag: string; value: Value };
        if (v.tag === "err" || v.tag === "none") {
          const dest = fact.failure!.destination;
          if (fact.conversion) {
            const packet = v.value instanceof Failure ? v.value : null;
            const source = packet?.variant ?? String(v.value);
            const value = fact.conversion.cases[source];
            if (value === undefined) throw Error("missing checked error conversion");
            conversions.push({ fn: key, at: e.at, source, target: value });
            if (packet && fact.conversion.kind === "include") throw new Return(v);
            const diagnostic = packet?.diagnostic
              ? withContext(packet.diagnostic, { fn: key, at: e.at, kind: "map", variant: value })
              : undefined;
            if (packet) release(packet, key, "map");
            throw new Return({
              tag: "err",
              value: diagnostic ? new Failure(value, [], diagnostic) : value,
            });
          }
          if (dest === "return") throw new Return(v);
          throw new Recover(dest, v.value);
        }
        return v.value;
      }
      if (op === "take" || op === "edit" || op === "read") {
        const place = args[0].name,
          b = slot(place),
          r = b.value as Resource;
        if (!live.has(r)) throw Error("dead resource");
        if (op === "take") {
          if (!b.owned) throw Error("invalid move");
          b.owned = false;
        }
        record(op, r, place);
        return r;
      }
      if (op) {
        const a = evaluate(args[0]) as bigint,
          b = evaluate(args[1]) as bigint;
        if (comparisons.full && comparisons.operators.includes(op)) return comparisons.compare(op, a, b);
        if (op === "==") return a === b;
        if (op === "<") return a < b;
        const n = op === "+" ? a + b : a - b;
        if (n < 0n || n > 0xffff_ffff_ffff_ffffn) {
          location = { file, at: e.at };
          throw new Fault("overflow", e.at, "U64 out of range");
        }
        return n;
      }
      if (fact.target || fact.payload) {
        // A later argument may propagate before the callee takes ownership.
        const values: Value[] = [];
        try {
          for (const arg of args) values.push(evaluate(arg));
        } catch (signal) {
          for (let i = values.length - 1; i >= 0; i--)
            if (args[i].op === "take" || facts.get(args[i])?.temporary === "resource")
              release(values[i], key, "argument " + i);
          throw signal;
        }
        if (fact.payload) {
          const diagnostic = diagnose
            ? describe({ ...fact.payload, code: errorCode(name)! }, values, {
                fn: key,
                at: e.at,
                kind: "origin",
                variant: name,
              })
            : undefined;
          return new Failure(name, values, diagnostic, fact.payload);
        }
        try {
          return invoke(fact.target!, values, depth + 1, fact.argumentTable);
        } finally {
          for (let i = values.length - 1; i >= 0; i--)
            if (args[i].op === "read" && facts.get(args[i])?.temporary === "resource")
              release(values[i], key, "temporary " + i);
        }
      }
      if (fact.fields)
        return { fields: new Map(fact.fields.map((field, i) => [field, evaluate(args[i])])) };
      if (name === "none") return { tag: name };
      if (["ok", "err", "some"].includes(name)) {
        const value = evaluate(args[0]);
        if (diagnose && name === "err" && typeof value === "string") {
          const code = errorCode(value);
          if (code)
            return {
              tag: name,
              value: new Failure(
                value,
                [],
                describe({ code, fields: [] }, [], {
                  fn: key,
                  at: e.at,
                  kind: "origin",
                  variant: value,
                }),
              ),
            };
        }
        return { tag: name, value };
      }
      if (name === "true" || name === "false") return name === "true";
      if (/^\d/.test(name)) return BigInt(name);
      if (name.startsWith('"')) {
        const r = new Resource(++serial, name.slice(1, -1));
        live.add(r);
        record("create", r, "literal");
        return r;
      }
      if (/^[A-Z]/.test(name)) return name;
      const [base, field] = name.split("."),
        b = slot(base),
        v = b.value;
      if (fact.transfer) b.owned = false;
      if (fact.projection && v instanceof Failure)
        return v.values[v.spec!.fields.findIndex((p) => p.name === fact.projection)];
      return field ? (v as { fields: Map<string, Value> }).fields.get(field)! : v;
    }
    function block(body: Stmt[], binding?: string, value?: Value) {
      scopes.push(new Map());
      try {
        if (binding) bind(binding, value!);
        for (const s of body) {
          tick(file, s.at);
          const { kind, name, value: e, arms } = s;
          if (kind === "while") {
            while (evaluate(e)) {
              iterations++;
              block(arms![0].body);
            }
            continue;
          }
          const v = evaluate(e);
          if (kind === "return") throw new Return(v);
          if (kind === "val" || kind === "var") bind(name!, v);
          else if (kind === "field_write") {
            const [base, field] = name!.split(".");
            (slot(base).value as { fields: Map<string, Value> }).fields.set(field, v);
          } else if (kind === "assign") slot(name!).value = v;
          else if (kind === "if") block(arms![v ? 0 : 1].body);
          else if (kind === "match") {
            const tagged = (
              typeof v === "string"
                ? { tag: v.split(".")[1] }
                : v instanceof Failure
                  ? { tag: v.variant.split(".")[1] }
                  : v
            ) as { tag: string; value?: Value };
            const arm = arms!.find((a) => a.tag === tagged.tag)!;
            block(arm.body, arm.binding, tagged.value);
          }
        }
      } finally {
        close();
      }
    }
    fn.params.forEach((p, i) => bind(p.name, args[i], p.mode === "take"));
    try {
      tick(file, fn.at);
      if (depth >= 64) throw new Fault("depth", fn.at, "call depth limit");
      block(fn.block);
      return null;
    } catch (signal) {
      if (signal instanceof Return) return signal.value;
      throw signal;
    } finally {
      close();
    }
  }
  try {
    const result = invoke(entry, inputs, 0);
    const failure =
      result && typeof result === "object" && "tag" in result && result.tag === "err"
        ? result
        : undefined;
    const diagnostic = failure?.value instanceof Failure ? failure.value.diagnostic : undefined;
    const value = output(result);
    release(result, entry, "result");
    if (issues && !failure) {
      const [error, ...secondary] = issues;
      return { ok: false, phase: "cleanup", error, cleanup: { secondary, omitted }, events };
    }
    return {
      ok: true,
      entry,
      type: start.fn.out,
      value,
      ...(diagnose ? { outcome: failure ? "failure" : "value", diagnostic } : {}),
      ...(issues ? { cleanup: { secondary: issues, omitted } } : {}),
      steps,
      iterations,
      ...(conversions.length ? { conversions } : {}),
      events,
    };
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    const file = location.file;
    return { ok: false, phase: "run", error: { file, ...e.report(files[file]) }, ...(issues ? { cleanup: { secondary: issues, omitted } } : {}), events };
  } finally {
    if (live.size) throw Error("unreleased resource");
  }
}
// Agent mode excludes interpreter traces, arbitrary messages, and raw program values.
export function agentReport(files: Record<string, string>, entry: string) {
  const r = run(files, entry, 100000, true);
  const schema = "tenon.diagnostic/1";
  if (!r.ok) return { schema, ok: false, phase: r.phase, code: r.error?.code };
  return { schema, ok: true, outcome: r.outcome, diagnostic: r.diagnostic ?? null };
}
if (import.meta.main) {
  const diagnose = Bun.argv[2] === "--diagnose";
  const [entry, ...paths] = Bun.argv.slice(diagnose || Bun.argv[2] === "--concise" ? 3 : 2);
  const files: Record<string, string> = Object.create(null);
  for (const path of paths) files[path] = await Bun.file(path).text();
  const result = diagnose
    ? agentReport(files, entry)
    : run(files, entry, 100000, false, Bun.argv[2] === "--concise" ? "concise" : "default-read");
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
