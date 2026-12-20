import { compile as branch, type Input } from "../narrowing/model";
import { compile } from "../check";
import { execute } from "../run";
import { build } from "../views/model";
import type { Module } from "../parse";
import { Fault } from "../../syntax/parse";

type Role = "producer" | "consumer" | "ordinary";
type Unit = { module: Module; role: Role };
const sources = (units: Module[]) => Object.fromEntries(units.map((m) => [m.name, m.src]));
type BranchPlan = Extract<ReturnType<typeof branch>, { accepted: true }>;
export type BranchCall = (
  entry: string,
  ...args: (boolean | Input)[]
) => ReturnType<BranchPlan["invoke"]>;

export function link(units: Unit[], parsed: ReadonlyMap<string, Module>) {
  const roles = new Map(units.map(({ module: m, role }) => [m.name, role]));
  const group = (role: Role) => units.filter((u) => u.role === role).map((u) => u.module);
  const ordinary = group("ordinary"),
    producers = group("producer"),
    consumers = group("consumer");
  for (const { module: m, role } of units) {
    for (const [dep, at] of m.imports) {
      const other = roles.get(dep);
      if (other === "consumer" || (role === "ordinary" && other !== "ordinary")) {
        const fault = new Fault(
          "combination",
          at,
          "unsupported module dependency " + m.name + " -> " + dep,
        );
        return { accepted: false as const, error: { module: m.name, ...fault.report(m.src) } };
      }
    }
  }
  const ordinarySources = sources(ordinary);
  const candidate = ordinary.length ? compile(ordinarySources, "concise", parsed) : undefined;
  if (candidate && !candidate.accepted) return candidate;
  const scalar = candidate;
  const edges = new Set<string>();
  function resolve(
    m: Module,
    id: string,
    target: string,
    arity: number,
    at: number,
  ): (args: bigint[]) => bigint {
    const [owner, member] = target.split(".");
    if (!m.imports.has(owner)) throw new Fault("import", at, owner);
    const f = parsed.get(owner)?.functions.get(member);
    if (!f) throw new Fault("unknown", at, target);
    if (!f.pub) throw new Fault("private", at, target);
    if (f.params.length !== arity) throw new Fault("arity", at, target);
    if (
      !scalar ||
      roles.get(owner) !== "ordinary" ||
      f.generic ||
      f.out !== "U64" ||
      f.params.some((p) => p.mode !== "copy" || p.type !== "U64")
    )
      throw new Fault(
        "combination",
        at,
        "expected an ordinary exported U64 function with U64 parameters",
      );
    edges.add(id + " -> " + target);
    return (args) => {
      const r = execute(scalar, ordinarySources, target, args);
      if (!r.ok) throw Error(JSON.stringify(r.error));
      return BigInt(String(r.value));
    };
  }
  const views = producers.length
    ? build(sources(producers), "unified", parsed, {
        ordinary: new Set(ordinary.map((m) => m.name)),
        resolve,
      })
    : undefined;
  if (views && !views.accepted) return views;
  const entries = new Map<string, BranchPlan>();
  for (const m of consumers) {
    if (!m.functions.size)
      return {
        accepted: false as const,
        error: { module: m.name, code: "profile", message: "branch module needs a function" },
      };
    for (const fn of m.functions.values()) {
      const id = m.name + "." + fn.name;
      const plan = branch({ app: m.src }, true, parsed, {
        module: m,
        fn: fn.name,
        views,
        resolve: (target, arity, at) => resolve(m, id, target, arity, at),
      });
      if (!plan.accepted) return plan;
      entries.set(id, plan);
    }
  }
  const invokeBranch: BranchCall = (entry, ...args) => {
    const plan = entries.get(entry);
    if (!plan) throw Error("unknown branch entry " + entry);
    return plan.invoke(...args);
  };
  return {
    accepted: true as const,
    invokeBranch,
    invoke: views?.invoke,
    interfaces: {
      branches: Object.fromEntries([...entries].map(([id, p]) => [id, p.traces])),
      borrowed: views?.summaries ?? [],
      ordinary: scalar?.reports ?? [],
      edges: [...edges].sort(),
    },
  };
}
