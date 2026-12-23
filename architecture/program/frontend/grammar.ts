import * as comparisons from "../comparisons";
import { readFileSync } from "node:fs";
import { Fault } from "../../syntax/parse";

// Independent recognizer for the checked-in EBNF. There is only one AST
// builder. The recognizer is also used to distinguish missing syntax support.
const draft = readFileSync(new URL("../../../grammar.ebnf", import.meta.url), "utf8");
const source = comparisons.full ? comparisons.candidateGrammar(draft) : draft;
type Node =
  | { kind: "seq" | "alt" | "many" | "maybe"; items: Node[] }
  | { kind: "literal" | "ref" | "lex"; text: string };
const rules = new Map<string, Node>();
const parts = source.match(/"[^"]*"|\?[^?]*\?|[a-zA-Z]+|\S/g)!;
let pos = 0;
function need(s: string) {
  if (parts[pos++] !== s) throw Error("EBNF expected " + s);
}
function atom(): Node {
  const t = parts[pos++];
  if (t.startsWith('"')) return { kind: "literal", text: t.slice(1, -1) };
  if (t.startsWith("?")) return { kind: "lex", text: t };
  if (["(", "[", "{"].includes(t)) {
    const item = choice();
    need(t === "(" ? ")" : t === "[" ? "]" : "}");
    return t === "(" ? item : { kind: t === "[" ? "maybe" : "many", items: [item] };
  }
  if (!/^[A-Za-z]+$/.test(t)) throw Error("EBNF atom " + t);
  return { kind: "ref", text: t };
}
function list(sep: string, kind: "seq" | "alt", item: () => Node): Node {
  const items = [item()];
  while (parts[pos] === sep) {
    pos++;
    items.push(item());
  }
  return items.length === 1 ? items[0] : { kind, items };
}
function choice(): Node {
  return list("|", "alt", () => list(",", "seq", atom));
}
while (pos < parts.length) {
  const name = parts[pos++];
  need("=");
  if (rules.has(name)) throw Error("duplicate " + name);
  rules.set(name, choice());
  need(";");
}
const reserved = new Set(
  "module import use pub fn val var let if else while return match read edit take try catch panic true false some none ok err struct enum trait impl for from view".split(
    " ",
  ),
);
const lexical: Record<string, (s: string) => boolean> = {
  name: (s) => /^[a-z]\w*$/.test(s) && !reserved.has(s),
  nominal: (s) => /^[A-Z]\w*$/.test(s),
  number: (s) => /^\d+$/.test(s),
  text: (s) => /^"[^"\\\r\n]*"$/.test(s),
};
const seen = new Set<string>();
function visit(n: Node) {
  if ("items" in n) n.items.forEach(visit);
  else if (n.kind === "ref" && !seen.has(n.text)) {
    seen.add(n.text);
    const rule = rules.get(n.text);
    if (!rule) throw Error("undefined rule " + n.text);
    visit(rule);
  }
}
visit({ kind: "ref", text: "file" });
if (seen.size !== rules.size) throw Error("unreachable EBNF rule");
export const productionCount = rules.size;
export function recognize(src: string) {
  const ts = [
    ...src.matchAll(comparisons.tokens(/\/\/[^\n]*|"[^"\n]*"|->|==|!=|=>|\?\.|\?:|[a-zA-Z_]\w*|\d+|\S/g)),
  ].filter((t) => !t[0].startsWith("//"));
  const memo = new Map<string, Set<number>>();
  let far = 0;
  function match(n: Node, start: number, rule: string): Set<number> {
    far = Math.max(far, start);
    const word = ts[start]?.[0] ?? "";
    if ("text" in n) {
      if (n.kind === "ref") {
        const key = n.text + "@" + start;
        if (!memo.has(key)) memo.set(key, match(rules.get(n.text)!, start, n.text));
        return memo.get(key)!;
      }
      return new Set((n.kind === "lex" ? lexical[rule](word) : n.text === word) ? [start + 1] : []);
    }
    if (n.kind === "seq") {
      let stops = new Set([start]);
      for (const item of n.items) {
        stops = new Set([...stops].flatMap((i) => [...match(item, i, rule)]));
        if (!stops.size) break;
      }
      return stops;
    }
    if (n.kind === "alt") return new Set(n.items.flatMap((x) => [...match(x, start, rule)]));
    const ends = new Set([start]);
    for (const i of ends) {
      for (const end of match(n.items[0], i, rule)) ends.add(end);
      if (n.kind === "maybe") break;
    }
    return ends;
  }
  if (!match(rules.get("file")!, 0, "file").has(ts.length))
    throw new Fault(
      "grammar",
      ts[far]?.index ?? src.length,
      "unexpected " + (ts[far]?.[0] ?? "end of input"),
    );
}
