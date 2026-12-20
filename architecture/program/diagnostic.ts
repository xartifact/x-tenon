import type { Payload } from "./parse";

// Host policy, independent of untrusted source text. Unknown errors get no field export.
export type Frame = { fn: string; at: number; kind: "origin" | "map"; variant: string };
export type Diagnostic = {
  code: string;
  fields: Record<string, string>;
  redacted: number;
  chain: Frame[];
  omitted: number;
  action: "inspect_config_location" | "inspect_error";
};

export function describe(spec: Payload, values: unknown[], origin: Frame): Diagnostic {
  const fields: Record<string, string> = {};
  const known = spec.code === "CFG001" && origin.variant === "FileError.InvalidFormat";
  let redacted = 0;
  for (const [i, p] of spec.fields.entries()) {
    const value = values[i];
    if (
      known &&
      ["line", "column"].includes(p.name) &&
      p.type === "U64" &&
      typeof value === "bigint"
    )
      fields[p.name] = value.toString();
    else redacted++;
  }
  const located =
    known &&
    Number(fields.line) > 0 &&
    Number(fields.column) > 0 &&
    Number(fields.line) <= 2147483647 &&
    Number(fields.column) <= 2147483647;
  return {
    code: spec.code,
    fields,
    redacted,
    chain: [origin],
    omitted: 0,
    action: located ? "inspect_config_location" : "inspect_error",
  };
}
export function withContext(d: Diagnostic, frame: Frame): Diagnostic {
  const chain = [frame, ...d.chain];
  let omitted = d.omitted;
  if (chain.length > 4) {
    chain.splice(3, 1);
    omitted++;
  }
  return { ...d, chain, omitted };
}
