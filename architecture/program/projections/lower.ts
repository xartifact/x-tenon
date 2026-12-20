import type { Module, Procedure } from "../parse";
import { Fault } from "../../syntax/parse";

// The experimental ABI numbers one slot per leaf in declaration order.
export function flatten(m: Module, fn: Procedure) {
  const bindings = new Map<string, { type: string; keys: string[] }>();
  const params = fn.params.flatMap((p) => {
    const record = m.data.get(p.type);
    if (!record) return [p];
    if (p.mode !== "read") throw new Fault("record_mode", p.at, "expected read " + p.type);
    const keys = record.fields.map((x) => x.name);
    bindings.set(p.name, { type: m.name + "." + p.type, keys });
    return keys.map((key) => ({ ...p, name: p.name + "." + key, type: "Bytes" }));
  });
  if (new Set(fn.params.map((p) => p.name)).size !== fn.params.length)
    throw new Fault("parameter", fn.at, "duplicate parameter");
  let f = { ...fn, params };
  const [src] = fn.from;
  const record = m.data.get(fn.out);
  if (record && fn.from.length === 1 && bindings.get(src)?.type === m.name + "." + fn.out) {
    f = {
      ...f,
      from: [],
      fieldFrom: Object.fromEntries(record.fields.map((k) => [k.name, [src + "." + k.name]])),
    };
  }
  return { f, bindings };
}
