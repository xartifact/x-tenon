// The default profile remains the archived draft. Select the experiment per process.
export const full = process.env.TENON_COMPARISONS === "full";
export const order = ["<", ">", "<=", ">="];
export const operators = [...order, "==", "!="];
export function candidateGrammar(grammar: string) {
  const old = 'comparison = "==" | "!=" | "<" ;';
  if (!grammar.includes(old))
    throw Error("review comparison grammar migration");
  return grammar.replace(
    old,
    'comparison = "==" | "!=" | "<" | ">" | "<=" | ">=" ;',
  );
}
export function tokens(base: RegExp) {
  return full
    ? new RegExp(base.source.replace("==|!=", "==|!=|<=|>="), base.flags)
    : base;
}
export function compare(op: string, a: bigint | boolean, b: bigint | boolean) {
  switch (op) {
    case "==":
      return a === b;
    case "!=":
      return a !== b;
    case "<":
      return a < b;
    case ">":
      return a > b;
    case "<=":
      return a <= b;
    case ">=":
      return a >= b;
    default:
      throw Error("unknown comparison");
  }
}
