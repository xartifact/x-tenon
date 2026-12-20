import type { Module, Procedure, Expr } from "../parse";
import { Fault } from "../../syntax/parse";
export const bad = Symbol("error");
export const none = Symbol("none");

// Resolve the outer wrappers independently of the record and enum names.
// Errors are identified by their declaring module even when short names collide.
export function classify(m: Module, modules: ReadonlyMap<string, Module>, fn: Procedure) {
  const canonical = fn.out.replace(/\bOption<([A-Z]\w*)>/g, "$1?");
  const result = /^Result<([A-Z]\w*\??), ([A-Z]\w*)>$/.exec(canonical);
  const success = result?.[1] ?? canonical;
  const nullable = success.endsWith("?");
  const recordName = success.replace(/\?$/, "");
  const borrowed = !!m.data.get(recordName)?.borrowed;
  if (fn.viewResult || fn.from.length || (!borrowed && !["U64", "U64?", "Bool"].includes(success)))
    throw new Fault("signature", fn.at, fn.out);
  let errorId: string | undefined;
  const variants = new Set<string>();
  if (result) {
    const name = result[2];
    const providers = [m, ...[...m.imports.keys()].map((k) => modules.get(k)!)].filter((d) =>
      d?.data.has(name),
    );
    if (providers.length > 1) throw new Fault("ambiguous", fn.at, name);
    const owner = providers[0],
      def = owner?.data.get(name);
    if (def?.kind !== "enum")
      throw new Fault("issue", fn.at, "expected visible error enum " + name);
    if (def.caseFields?.size || !def.fields.length)
      throw new Fault("profile", fn.at, "expected nonempty payload-free error enum");
    errorId = owner.name + "." + name;
    for (const tag of def.fields) variants.add(name + "." + tag.name);
  }
  return {
    fallible: !!result,
    errorId,
    variants,
    nullable,
    borrowed,
    canonical,
    recordName,
    payload: borrowed ? m.name + "." + success : success,
  };
}
export function payload(e: Expr, shape: ReturnType<typeof classify>) {
  const named = (e: Expr, s: string) => e.name === s && !e.op && !e.base && !e.receiver;
  if (shape.fallible) {
    if (e.args?.length !== 1) throw new Fault("result", e.at, "return ok(value) or err(error)");
    const x = e.args[0];
    if (named(e, "err")) {
      if (!named(x, x.name) || x.args || !shape.variants.has(x.name))
        throw new Fault("variant", x.at, x.name);
      return bad;
    }
    if (!named(e, "ok")) throw new Fault("result", e.at, "expected ok or err");
    e = x;
  }
  if (!shape.nullable) return e;
  if (named(e, "none") && !e.args) return none;
  if (!named(e, "some") || e.args?.length !== 1)
    throw new Fault("optional", e.at, "return some(record) or none");
  return e.args[0];
}
