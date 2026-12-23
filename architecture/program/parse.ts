import * as comparisons from "./comparisons";
import type { Requirement, Implementation, Binding } from "./protocol";
import { parse, Fault, type Data, type Fn } from "../syntax/parse";
export type Expr = {
  at: number;
  name: string;
  args?: Expr[];
  receiver?: string;
  base?: Expr;
  op?: string;
  handler?: { binding: string; type: string };
};
export type Arm = { at: number; tag: string; binding?: string; body: Stmt[] };
export type Stmt = { at: number; kind: string; name?: string; value: Expr; arms?: Arm[] };
export type Procedure = Fn & { pub: boolean; block: Stmt[] };
export type ErrorMap = {
  at: number;
  from: string;
  to: string;
  entries: { at: number; source: string; target: string }[];
};
export type Payload = { code: string; fields: { name: string; type: "U64" | "String" }[] };
export type Module = {
  protocols: Map<string, Requirement>;
  implementations: Implementation[];
  mappings: ErrorMap[];
  name: string;
  src: string;
  data: Map<
    string,
    Data & {
      source: string;
      borrowed?: boolean;
      members?: string[];
      caseFields?: Map<string, string>;
      payloads?: Map<string, Payload>;
    }
  >;
  extensions: Map<string, number>;
  imports: Map<string, number>;
  functions: Map<string, Procedure>;
};
const reserved = new Set(
  "module import pub fn val let var if else while return match read edit take try catch panic true false some none ok err".split(
    " ",
  ),
);
export function readModule(
  src: string,
  views = false,
  records = false,
  paths = false,
  optional = false,
  branching = false,
): Module {
  const ts = [...src.matchAll(comparisons.tokens(/\/\/[^\n]*|->|==|!=|=>|[A-Za-z_]\w*|\d+|"[^"\n]*"|\S/g))].filter(
    (t) => !t[0].startsWith("//"),
  );
  let i = 0;
  const at = () => ts[i]?.index ?? src.length;
  const peek = () => ts[i]?.[0] ?? "";
  const eat = (x: string) => peek() === x && !!++i;
  function need(x: string) {
    if (!eat(x)) throw new Fault("expected", at(), "expected " + x);
  }
  function id() {
    if (!/^[a-z]\w*$/.test(peek()) || reserved.has(peek()))
      throw new Fault("identifier", at(), "expected lowercase identifier");
    return ts[i++][0];
  }
  function atom(): Expr {
    let value = primary();
    while (peek() === "?" || peek() === ".") {
      if (eat(".")) {
        const site = at(),
          member = id();
        need("(");
        const prefix = ["read", "edit", "take"].includes(value.op ?? "") ? value.op : undefined;
        value = {
          name: "$temp." + member,
          at: site,
          base: prefix ? value.args![0] : value,
          receiver: prefix,
          args: argumentsList(),
        };
        continue;
      }
      const start = at();
      if (optional && ts[i + 1]?.[0] === ":" && ts[i + 1].index === start + 1) break;
      if (optional && ts[i + 1]?.[0] === "." && ts[i + 1].index === start + 1) {
        need("?");
        need(".");
        const field = id();
        value = { at: start, name: field, op: "?.", args: [value] };
        continue;
      }
      need("?");
      value = { at: start, name: "?", op: "?", args: [value] };
    }
    return value;
  }
  function primary(): Expr {
    if (peek() === "try" && ts[i + 1]?.[0] === "{") {
      const start = at();
      need("try");
      need("{");
      const body = expr();
      need("}");
      need("catch");
      need("(");
      const binding = id();
      need(":");
      if (!/^[A-Z]/.test(peek())) throw new Fault("error_type", at(), "expected error enum");
      const type = ts[i++][0];
      need(")");
      need("{");
      const fallback = expr();
      need("}");
      return {
        at: start,
        name: "recover",
        op: "recover",
        args: [body, fallback],
        handler: { binding, type },
      };
    }
    const start = at();
    if (eat("panic")) {
      need("(");
      if (!peek().startsWith('"'))
        throw new Fault("panic_message", at(), "expected literal diagnostic");
      const message = ts[i++][0].slice(1, -1);
      need(")");
      return { at: start, op: "panic", name: message };
    }
    for (const op of ["try", "read", "take", "edit"])
      if (eat(op)) {
        const value = op === "try" ? atom() : primary();
        if (op !== "try" && value.args && /^[a-z]\w*\.[a-z]/.test(value.name))
          return { ...value, at: start, receiver: op };
        return { at: start, name: op, op, args: [value] };
      }
    if (/^(\d|"|true$|false$|none$)/.test(peek())) return { at: start, name: ts[i++][0] };
    let name = /^[A-Z]/.test(peek()) || ["some", "ok", "err"].includes(peek()) ? ts[i++][0] : id();
    if (eat(".")) name += "." + (/^[A-Z]/.test(peek()) ? ts[i++][0] : id());
    if (!eat("(")) return { at: start, name };
    return { at: start, name, args: argumentsList() };
  }
  function argumentsList() {
    const args: Expr[] = [];
    if (!eat(")")) {
      do {
        args.push(expr());
      } while (eat(","));
      need(")");
    }
    return args;
  }
  function sum(): Expr {
    let left = atom();
    while (["+", "-"].includes(peek())) {
      const op = ts[i++][0];
      left = { at: left.at, name: op, op, args: [left, atom()] };
    }
    return left;
  }
  function expr(): Expr {
    const left = sum();
    if (optional && peek() === "?" && ts[i + 1]?.[0] === ":" && ts[i + 1].index === at() + 1) {
      const start = at();
      need("?");
      need(":");
      return { at: start, name: "?:", op: "?:", args: [left, expr()] };
    }
    if (comparisons.full ? !comparisons.operators.includes(peek()) :
      !["<", "=="].includes(peek()) && !(branching && peek() === "!=")) return left;
    const op = ts[i++][0];
    return { at: comparisons.full ? ts[i-1].index! : left.at, name: op, op, args: [left, sum()] };
  }
  function patterns(asValue: boolean): Arm[] {
    const arms: Arm[] = [];
    need("{");
    while (!eat("}")) {
      const a = at(),
        tag = peek();
      if (!/^[A-Z]/.test(tag) && !["some", "none", "ok", "err"].includes(tag))
        throw new Fault("pattern", a, "expected pattern");
      i++;
      let binding: string | undefined;
      if (tag !== "none" && (!/^[A-Z]/.test(tag) || peek() === "(")) {
        need("(");
        binding = id();
        need(")");
      }
      need("=>");
      arms.push({
        at: a,
        tag,
        binding,
        body: asValue ? [{ at: at(), kind: "yield", value: expr() }] : block(),
      });
    }
    return arms;
  }
  function block(): Stmt[] {
    need("{");
    const body: Stmt[] = [];
    while (!eat("}")) {
      const start = at(),
        kind = peek();
      if (kind === "let") throw new Fault("legacy_binding", start, "use val instead of let");
      if (paths && kind === "val" && ts[i + 1]?.[0] === "{") {
        need("val");
        need("{");
        const keys: string[] = [];
        do {
          keys.push(id());
        } while (eat(","));
        need("}");
        need("=");
        const source = id();
        for (const key of keys)
          body.push({
            at: start,
            kind: "val",
            name: key,
            value: { name: source + "." + key, at: start },
          });
        continue;
      }
      if (eat("val") || eat("var")) {
        const name = id();
        need("=");
        if (branching && kind === "val" && eat("match")) {
          const value = expr();
          body.push({ at: start, kind: "match_val", name, value, arms: patterns(true) });
        } else body.push({ at: start, kind, name, value: expr() });
      } else if (eat("return")) body.push({ at: start, kind, value: expr() });
      else if (eat("if") || eat("while")) {
        const value = expr(),
          yes = block(),
          no = kind === "if" && eat("else") ? block() : [];
        body.push({
          at: start,
          kind,
          value,
          arms: [
            { at: start, tag: "yes", body: yes },
            { at: start, tag: "no", body: no },
          ],
        });
      } else if (eat("match")) {
        const value = expr();
        body.push({ at: start, kind, value, arms: patterns(false) });
      } else if (ts[i + 1]?.[0] === "." && ts[i + 3]?.[0] === "=") {
        const name = id();
        need(".");
        const field = id();
        need("=");
        body.push({ at: start, kind: "field_write", name: name + "." + field, value: expr() });
      } else if (ts[i + 1]?.[0] === "=") {
        const name = id();
        need("=");
        body.push({ at: start, kind: "assign", name, value: expr() });
      } else body.push({ at: start, kind: "call", value: expr() });
    }
    return body;
  }
  function typeName() {
    if (!/^[A-Z]/.test(peek())) throw new Fault("error_type", at(), "expected named enum");
    return ts[i++][0];
  }
  const protocols: Module["protocols"] = new Map(),
    implementations: Implementation[] = [];
  function provider() {
    if (/^\d|^"/.test(peek())) return ts[i++][0];
    return id();
  }
  const mappings: ErrorMap[] = [];
  need("module");
  const data: Module["data"] = new Map();
  const name = id(),
    imports = new Map<string, number>(),
    functions = new Map<string, Procedure>();
  while (eat("import")) {
    const a = at(),
      dep = id();
    if (dep === name || imports.has(dep)) throw new Fault("import", a, dep);
    imports.set(dep, a);
  }
  const extensions = new Map<string, number>();
  while (eat("use")) {
    const site = at(),
      dep = id();
    need(".");
    const target = dep + "." + id();
    if (!imports.has(dep) || extensions.has(target))
      throw new Fault("extension_import", site, target);
    extensions.set(target, site);
  }
  while (peek()) {
    const pub = eat("pub"),
      start = at();
    if (records && pub && eat("view")) {
      need("struct");
      const name = typeName(),
        fields: Data["fields"] = [];
      if (data.has(name) || ["Bool", "U64", "Bytes", "Unit"].includes(name))
        throw new Fault("duplicate", start, name);
      need("{");
      do {
        const site = at(),
          field = id();
        need(":");
        need("Bytes");
        if (fields.some((x) => x.name === field)) throw new Fault("duplicate", site, field);
        fields.push({ at: site, name: field, type: "Bytes" });
      } while (eat(","));
      need("}");
      data.set(name, {
        name,
        kind: "struct",
        at: start,
        fields,
        borrowed: true,
        source: src.slice(start, at()),
      });
      continue;
    }
    if (pub && (eat("trait") || eat("protocol"))) {
      const name = typeName(),
        items = new Map<string, string>();
      if (name === "Error" || protocols.has(name)) throw new Fault("duplicate", start, name);
      need("{");
      while (!eat("}")) {
        const site = at(),
          key = id();
        need(":");
        const type = typeName();
        if (!["U64", "Code"].includes(type)) throw new Fault("requirement_type", site, type);
        if (items.has(key)) throw new Fault("duplicate", site, key);
        items.set(key, type);
        if (!eat(",")) {
          need("}");
          break;
        }
      }
      if (!items.size) throw new Fault("empty_protocol", start, name);
      protocols.set(name, { at: start, items });
      continue;
    }
    if (eat("impl")) {
      const protocol = typeName();
      need("for");
      const target = typeName(),
        items = new Map<string, Binding>();
      need("{");
      while (!eat("}")) {
        const site = at(),
          key = id();
        if (items.has(key)) throw new Fault("duplicate", site, key);
        need("=");
        if (eat("{")) {
          const cases = new Map<string, string>();
          while (!eat("}")) {
            const tag = typeName();
            if (cases.has(tag)) throw new Fault("duplicate", site, tag);
            need("=>");
            cases.set(tag, provider());
            if (!eat(",")) {
              need("}");
              break;
            }
          }
          items.set(key, cases);
        } else items.set(key, provider());
        if (!eat(",")) {
          need("}");
          break;
        }
      }
      implementations.push({ at: start, protocol, target, items, derived: false });
      continue;
    }
    if (pub && eat("error")) {
      const name = typeName();
      if (data.has(name) || name === "T" || name === "Nothing")
        throw new Fault("duplicate", start, name);
      const payloads = new Map<string, Payload>();
      const fields: Data["fields"] = [];
      need("{");
      while (!eat("}")) {
        const site = at(),
          tag = typeName();
        if (payloads.has(tag)) throw new Fault("duplicate", site, tag);
        const params: Payload["fields"] = [];
        if (eat("(")) {
          do {
            const field = id();
            if (params.some((p) => p.name === field)) throw new Fault("duplicate", site, field);
            need(":");
            if (eat("U64")) params.push({ name: field, type: "U64" });
            else if (eat("take") && eat("String")) params.push({ name: field, type: "String" });
            else throw new Fault("payload_type", at(), "expected U64 or take String");
          } while (eat(","));
          need(")");
        }
        need("=");
        if (!/^"[A-Z][A-Z0-9_]{2,31}"$/.test(peek())) throw new Fault("error_code", at(), tag);
        const code = ts[i++][0].slice(1, -1);
        payloads.set(tag, { code, fields: params });
        fields.push({ at: site, name: tag, type: "" });
        if (!eat(",")) {
          need("}");
          break;
        }
      }
      const source = "enum " + name + " { " + [...payloads.keys()].join(", ") + " }";
      data.set(name, { kind: "enum", name, at: start, fields, payloads, source });
      continue;
    }
    if (pub && eat("errors")) {
      const name = typeName();
      if (name === "T" || name === "Nothing" || data.has(name))
        throw new Fault("duplicate", start, name);
      need("=");
      const members = [typeName()];
      while (eat("|")) members.push(typeName());
      if (members.length < 2 || new Set(members).size !== members.length)
        throw new Fault("error_members", start, "expected distinct error sources");
      // The signature checker needs only a nominal enum. Actual cases are linked before checking bodies.
      data.set(name, {
        kind: "enum",
        at: start,
        name,
        members,
        fields: [],
        source: "enum " + name + " { " + members.join(", ") + " }",
      });
      continue;
    }
    if (!pub && eat("map")) {
      const from = typeName();
      need("->");
      const to = typeName(),
        entries: ErrorMap["entries"] = [];
      need("{");
      while (!eat("}")) {
        const site = at();
        let source = typeName();
        if (eat(".")) source += "." + typeName();
        need("=>");
        entries.push({ at: site, source, target: typeName() });
        if (!eat(",")) {
          need("}");
          break;
        }
      }
      mappings.push({ at: start, from, to, entries });
      continue;
    }
    if (pub && eat("enum")) {
      const name = typeName(),
        caseFields = new Map<string, string>(),
        fields: Data["fields"] = [];
      if (data.has(name) || ["T", "Nothing", "Code"].includes(name))
        throw new Fault("duplicate", start, name);
      need("{");
      while (!eat("}")) {
        const site = at(),
          tag = typeName();
        if (eat("(")) {
          caseFields.set(tag, id());
          need(":");
          need("U64");
          need(")");
        }
        fields.push({ at: site, name: tag, type: "" });
        if (!eat(",")) {
          need("}");
          break;
        }
      }
      const source = "enum " + name + " { " + fields.map((f) => f.name).join(", ") + " }";
      data.set(name, { at: start, kind: "enum", fields, name, source, caseFields });
      continue;
    }
    if (pub && peek() === "struct") {
      while (peek() && peek() !== "}") i++;
      need("}");
      const source = src.slice(start, at());
      const ds = parse(" ".repeat(start) + source, "typed"),
        d = ds[0];
      if (
        ds.length !== 1 ||
        d.kind === "fn" ||
        !/^[A-Z]/.test(d.name) ||
        d.name === "T" ||
        d.name === "Nothing" ||
        data.has(d.name) ||
        d.fields.some((x) =>
          d.kind === "struct" ? x.type !== "U64" || !/^[a-z]/.test(x.name) : !/^[A-Z]/.test(x.name),
        )
      )
        throw new Fault("data", start, "expected unique public scalar record or enum");
      data.set(d.name, { ...d, source });
      continue;
    }
    need("fn");
    while (peek() && peek() !== "{") i++;
    const ds = parse(
        " ".repeat(start) + src.slice(start, at()),
        "typed",
        true,
        views,
        records,
        paths,
        optional,
      ),
      f = ds[0];
    if (ds.length !== 1 || f?.kind !== "fn" || f.body || (!views && f.from.length))
      throw new Fault("signature", start, "expected one owned-result function");
    for (const x of [f, ...f.params])
      if (reserved.has(x.name) || !/^[a-z]\w*$/.test(x.name))
        throw new Fault("identifier", x.at, x.name);
    if (functions.has(f.name)) throw new Fault("duplicate", start, f.name);
    functions.set(f.name, { ...f, pub, block: block() });
  }
  return { src, data, name, extensions, imports, functions, mappings, protocols, implementations };
}
