import type { Module } from "./parse";
import { Fault } from "../syntax/parse";

export type Requirement = { at: number; items: Map<string, string> };
export type Binding = string | Map<string, string>;
export type Implementation = {
  at: number;
  protocol: string;
  target: string;
  items: Map<string, Binding>;
  derived: boolean;
};
export type Selector = { field: string } | { constant: string };
export type Witness = {
  protocol: string;
  target: string;
  member: string;
  type: string;
  derived: boolean;
  choices: Record<string, Selector>;
};
export type Registry = Map<string, Witness>;
export const key = (protocol: string, target: string, member: string) =>
  [protocol, target, member].join(".");
const builtin: Requirement = { at: 0, items: new Map([["code", "Code"]]) };

export function requirements(m: Module, modules: Map<string, Module>) {
  const defs = new Map(m.protocols);
  defs.set("Error", builtin);
  for (const [id, at] of m.imports) {
    const dep = modules.get(id);
    if (!dep) throw new Fault("import", at, id);
    for (const [name, def] of dep.protocols) {
      if (defs.has(name)) throw new Fault("ambiguous_protocol", at, name);
      defs.set(name, def);
    }
  }
  return defs;
}

// User implementations and generated Error implementations pass through this same checker.
export function linkProtocols(
  m: Module,
  defs: Map<string, Requirement>,
  registry: Registry,
  codes: Set<string>,
  duplicates: ReadonlySet<string>,
) {
  const impls: Implementation[] = [];
  for (const d of m.data.values()) {
    if (!d.payloads || d.members) continue;
    const cases = new Map([...d.payloads].map(([tag, p]) => [tag, JSON.stringify(p.code)]));
    impls.push({
      at: d.at,
      protocol: "Error",
      target: d.name,
      derived: true,
      items: new Map([["code", cases]]),
    });
  }
  for (const impl of [...impls, ...m.implementations]) {
    const { protocol, target, items, at, derived } = impl;
    const def = defs.get(protocol);
    if (!def) throw new Fault("unknown_protocol", at, protocol);
    const d = m.data.get(target);
    if (!d || d.members) throw new Fault("impl_owner", at, target);
    const tags = d.kind === "enum" ? d.fields.map((f) => f.name) : ["*"];
    for (const member of items.keys())
      if (!def.items.has(member)) throw new Fault("extra_member", at, member);
    for (const [member, type] of def.items) {
      const id = key(protocol, duplicates.has(target) ? m.name + "." + target : target, member);
      if (registry.has(id)) throw new Fault("duplicate_impl", at, id);
      const binding = items.get(member);
      if (!binding) throw new Fault("missing_member", at, id);
      if (typeof binding !== "string" && [...binding.keys()].some((t) => !tags.includes(t)))
        throw new Fault("unknown_case", at, id);
      const choices: Record<string, Selector> = {};
      for (const tag of tags) {
        const source = typeof binding === "string" ? binding : binding.get(tag);
        if (!source) throw new Fault("impl_coverage", at, id + " missing " + tag);
        if (type === "Code") {
          if (!/^"[A-Z][A-Z0-9_]{2,31}"$/.test(source))
            throw new Fault("member_type", at, id + " needs Code");
          const code = source.slice(1, -1);
          if (protocol === "Error") {
            if (codes.has(code)) throw new Fault("duplicate_code", at, code);
            codes.add(code);
          }
          choices[tag] = { constant: code };
        } else if (/^\d+$/.test(source)) {
          if (BigInt(source) > 0xffff_ffff_ffff_ffffn) throw new Fault("range", at, source);
          choices[tag] = { constant: source };
        } else {
          const ok =
            d.kind === "struct"
              ? d.fields.some((f) => f.name === source && f.type === "U64")
              : d.caseFields?.get(tag) === source ||
                d.payloads?.get(tag)?.fields.some((f) => f.name === source && f.type === "U64");
          if (!ok) throw new Fault("member_type", at, id + " needs readable U64 for " + tag);
          choices[tag] = { field: source };
        }
      }
      registry.set(id, { protocol, target, member, type, derived, choices });
    }
  }
}
export function select(w: Witness, tag: string, read: (field: string) => unknown) {
  const choice = w.choices[tag] ?? w.choices["*"];
  if (!choice) throw Error("unresolved protocol case " + tag);
  if ("field" in choice) return read(choice.field);
  return w.type === "U64" ? BigInt(choice.constant) : choice.constant;
}
