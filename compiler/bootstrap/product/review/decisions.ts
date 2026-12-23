// The host binds one response to one request. No paths or source text from
// the model are passed to stage. An invalid batch cannot partially approve.
export type Action = "approve" | "reject" | "defer";
export type Ticket = { snapshot: string; id: string | null };
export function ticket(report: any): Ticket {
  if (
    report.schema !== "tenon.agent/0.2-draft1" ||
    !/^[a-f0-9]{64}$/.test(report.snapshot) ||
    !Array.isArray(report.suggestions) ||
    report.suggestions.length > 1
  )
    throw Error("invalid review");
  const edit = report.suggestions[0];
  if (
    edit &&
    (!/^[a-f0-9]{64}$/.test(edit.id) ||
      edit.requiresReview !== true ||
      edit.verified?.phase !== "emit")
  )
    throw Error("invalid edit");
  return Object.freeze({ snapshot: report.snapshot, id: edit?.id ?? null });
}
export function decide(keys: string[], answer: string): Action[] | null {
  let result;
  try {
    result = JSON.parse(answer);
  } catch {
    return null;
  }
  if (
    !Array.isArray(result) ||
    result.length !== keys.length ||
    new Set(keys).size !== keys.length
  )
    return null;
  for (let i = 0; i < result.length; i++) {
    if (
      !Array.isArray(result[i]) ||
      result[i].length !== 2 ||
      result[i][0] !== keys[i] ||
      !["approve", "reject", "defer"].includes(result[i][1])
    )
      return null;
  }
  return result.map((x) => x[1]);
}
export function stageArgs(t: Ticket, action: Action, out: string) {
  if (action !== "approve" || !t.id) return null;
  return ["--expect-snapshot", t.snapshot, "--approve", t.id, "-o", out];
}
// Bind the decision to the evidence and external contract, even for identical edits.
export function key(info: unknown) {
  return new Bun.CryptoHasher("sha256")
    .update(JSON.stringify(info))
    .digest("hex")
    .slice(0, 12);
}
