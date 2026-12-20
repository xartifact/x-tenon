export const styles = ["prefix", "typed", "bare"] as const;
export type Style = (typeof styles)[number];
export type Mode = "read" | "edit" | "take" | "copy";
export type Param = { at: number; name: string; mode: Mode; type: string };
type Place = { at: number; path: string };
type Arg = Place & { mode: Mode };
type Body =
  | { kind: "get"; value: Place }
  | { kind: "set"; target: Place; value: Place }
  | { kind: "call"; callee: Place; args: Arg[] };
export type Fn = {
  kind: "fn";
  at: number;
  name: string;
  generic: string;
  bound?: string;
  params: Param[];
  out: string;
  from: string[];
  viewResult?: boolean;
  fieldFrom?: Record<string, string[]>;
  body?: Body;
};
export type Data = {
  kind: "struct" | "enum" | "opaque";
  at: number;
  name: string;
  fields: { name: string; type: string; at: number }[];
};
export type Decl = Fn | Data;
export class Fault extends Error {
  constructor(
    public code: string,
    public at: number,
    message: string,
  ) {
    super(message);
  }
  report(src: string) {
    const lines = src.slice(0, this.at).split("\n");
    return {
      code: this.code,
      line: lines.length,
      column: lines.at(-1)!.length + 1,
      message: this.message,
    };
  }
}
const reserved = new Set("fn struct enum opaque from view read edit take copy".split(" "));
export function parse(
  src: string,
  style: Style,
  protocols = false,
  views = false,
  records = false,
  paths = false,
  optional = false,
): Decl[] {
  if (!styles.includes(style)) throw Error("unknown style");
  const tokens = [...src.matchAll(/\/\/[^\n]*|->|[a-zA-Z_][a-zA-Z_0-9]*|\S/g)].filter(
    (m) => !m[0].startsWith("//"),
  );
  let i = 0;
  const at = () => tokens[i]?.index ?? src.length;
  const peek = () => tokens[i]?.[0] ?? "";
  const eat = (s: string) => (peek() === s ? (i++, true) : false);
  function need(s: string) {
    if (!eat(s)) throw new Fault("expected", at(), "expected " + s + ", got " + (peek() || "EOF"));
  }
  function id() {
    if (!/^[a-zA-Z_]/.test(peek()) || reserved.has(peek()))
      throw new Fault("identifier", at(), "expected identifier, got " + (peek() || "EOF"));
    return tokens[i++][0];
  }
  function list<T>(close: string, one: () => T): T[] {
    const items: T[] = [];
    while (!eat(close)) {
      items.push(one());
      if (eat(close)) break;
      need(",");
    }
    return items;
  }
  function type(depth = 0): string {
    if (depth > 32) throw new Fault("depth", at(), "type nesting exceeds 32");
    let name = id();
    if (eat("<")) {
      const args = list(">", () => type(depth + 1));
      if (!args.length) throw new Fault("arity", at(), "empty type arguments");
      name += "<" + args.join(", ") + ">";
    }
    if (eat("?")) name += "?";
    if (optional && peek() === "?")
      throw new Fault("nested_optional", at(), "nested optional types are outside this profile");
    return name;
  }
  function mode(): Mode {
    for (const m of ["read", "edit", "take"] as const) if (eat(m)) return m;
    return "copy";
  }
  function place(): Place {
    const start = at();
    let path = id();
    while (eat(".")) path += "." + id();
    return { at: start, path };
  }
  function body(): Body {
    const first = place();
    if (eat("=")) return { kind: "set", target: first, value: place() };
    if (eat("("))
      return {
        kind: "call",
        callee: first,
        args: list(")", () => {
          const m = mode();
          return { ...place(), mode: m };
        }),
      };
    return { kind: "get", value: first };
  }
  const decls: Decl[] = [];
  while (peek()) {
    const start = at();
    if (eat("opaque")) {
      decls.push({ kind: "opaque", name: id(), at: start, fields: [] });
      continue;
    }
    if (peek() === "struct" || peek() === "enum") {
      const kind = eat("struct") ? "struct" : "enum";
      if (kind === "enum") need("enum");
      const name = id();
      need("{");
      const fields = list("}", () => {
        const start = at(),
          name = id();
        if (kind === "struct") need(":");
        return { at: start, name, type: kind === "struct" ? type() : "" };
      });
      decls.push({ kind, name, fields, at: start });
      continue;
    }
    if (style !== "bare") need("fn");
    const name = id();
    let generic = "",
      bound = "";
    if (eat("<")) {
      generic = id();
      need(":");
      if (protocols && peek() !== "Copy") bound = id();
      else need("Copy");
      need(">");
    }
    need("(");
    const params = list(")", () => {
      const start = at();
      let intent: Mode = style === "prefix" ? mode() : "copy";
      const name = id();
      need(":");
      if (style !== "prefix") intent = mode();
      return { at: start, name, mode: intent, type: type() };
    });
    let out = "Unit",
      view = false;
    const from: string[] = [];
    let fieldFrom: Fn["fieldFrom"];
    if (eat("->")) {
      view = eat("view");
      out = type();
      if ((view && (!views || peek() === "from")) || (optional && peek() === "from")) {
        need("from");
        if (records && eat("(")) {
          fieldFrom = Object.create(null) as Record<string, string[]>;
          do {
            const key = id();
            need(":");
            if (Object.hasOwn(fieldFrom, key))
              throw new Fault("source", at(), "duplicate field " + key);
            const names: string[] = [];
            do {
              names.push(paths ? place().path : id());
            } while (eat("|"));
            fieldFrom[key] = names;
          } while (eat(","));
          need(")");
        } else
          do {
            from.push(paths ? place().path : id());
          } while (eat("|"));
      }
    }
    const impl = eat("{") ? body() : undefined;
    if (impl) need("}");
    decls.push({
      kind: "fn",
      at: start,
      name,
      generic,
      ...(bound ? { bound } : {}),
      params,
      out,
      ...(views && view ? { viewResult: true } : {}),
      from,
      ...(fieldFrom ? { fieldFrom } : {}),
      body: impl,
    });
  }
  return decls;
}
export function shape(d: Decl) {
  if (d.kind !== "fn")
    return { kind: d.kind, name: d.name, fields: d.fields.map((f) => [f.name, f.type]) };
  return {
    kind: d.kind,
    name: d.name,
    generic: d.generic,
    params: d.params.map((p) => [p.name, p.mode, p.type]),
    out: d.out,
    ...(d.viewResult ? { viewResult: true } : {}),
    from: [...d.from].sort(),
    ...(d.fieldFrom ? { fieldFrom: d.fieldFrom } : {}),
  };
}
export function printFn(f: Fn, style: Style) {
  const params = f.params.map((p) => {
    const m = p.mode === "copy" ? "" : p.mode + " ";
    return style === "prefix" ? m + p.name + ": " + p.type : p.name + ": " + m + p.type;
  });
  const result = f.fieldFrom
    ? (f.viewResult ? " -> view " : " -> ") +
      f.out +
      " from (" +
      Object.entries(f.fieldFrom)
        .map(([k, v]) => k + ": " + v.join(" | "))
        .join(", ") +
      ")"
    : f.from.length
      ? " -> view " + f.out + " from " + f.from.join(" | ")
      : f.viewResult
        ? " -> view " + f.out
        : f.out === "Unit"
          ? ""
          : " -> " + f.out;
  return (
    (style === "bare" ? "" : "fn ") +
    f.name +
    (f.generic ? "<" + f.generic + ": " + (f.bound ?? "Copy") + ">" : "") +
    "(" +
    params.join(", ") +
    ")" +
    result
  );
}
