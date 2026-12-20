import { Fault } from "../syntax/parse";
import type { Module } from "./parse";
export type Conversion = {
  from: string;
  to: string;
  kind: "include" | "map";
  cases: Record<string, string>;
};

// Resolve direct declarations once per defining module. A consumer cannot install a
// conversion into someone else's public type, and there is no transitive search.
export function linkGroups(m: Module, visible: Module["data"]) {
  const rules = new Map<string, Conversion>();

  for (const d of m.data.values()) {
    if (!d.members) continue;
    d.fields = [];
    for (const from of d.members) {
      const cases: Record<string, string> = {};
      const source = visible.get(from);
      if (source?.kind !== "enum" || source.members || source.caseFields?.size)
        throw new Fault("error_source", d.at, "expected plain enum " + from);
      if (source.payloads) {
        d.payloads ??= new Map();
        for (const [tag, spec] of source.payloads) d.payloads.set(from + "." + tag, spec);
      }
      for (const item of source.fields) {
        const name = from + "." + item.name;
        d.fields.push({ ...item, name });
        cases[name] = name;
      }
      rules.set(from + ":" + d.name, { from, to: d.name, kind: "include", cases });
    }
  }
  return rules;
}

export function linkMaps(m: Module, visible: Module["data"], rules: Map<string, Conversion>) {
  for (const { from, to, at, entries } of m.mappings) {
    const key = from + ":" + to;
    if (from === to || rules.has(key)) throw new Fault("ambiguous_map", at, key);
    if (!m.data.has(to)) throw new Fault("foreign_target", at, to);
    const source = visible.get(from),
      target = m.data.get(to);
    if (
      source?.kind !== "enum" ||
      target?.kind !== "enum" ||
      target.members ||
      source.caseFields?.size ||
      target.caseFields?.size
    )
      throw new Fault("error_source", at, key);
    const remaining = new Set(source.fields.map((x) => x.name));
    const targets = new Set(target.fields.map((x) => x.name));
    const cases: Record<string, string> = {};
    for (const x of entries) {
      if (!remaining.delete(x.source))
        throw new Fault("map_case", x.at, "unknown or repeated " + from + "." + x.source);
      if (!targets.has(x.target)) throw new Fault("map_target", x.at, to + "." + x.target);
      if (target.payloads)
        throw new Fault("map_payload", x.at, "use an explicit constructor for a declared error");
      cases[source.members ? x.source : from + "." + x.source] = to + "." + x.target;
    }
    if (remaining.size)
      throw new Fault("incomplete_map", at, from + " missing " + [...remaining].sort().join(", "));
    rules.set(key, { from, to, kind: "map", cases });
  }
  return rules;
}
