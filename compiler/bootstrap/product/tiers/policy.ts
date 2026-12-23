import type { Action } from "../review/decisions";
export type Tier = "Small" | "Plan";
export const strong = "Plan";
// The host, not the model, determines what context is actually available.
export function route(
  hasEdit: boolean,
  local: string | null,
  expanded: string | null,
  hasExcerpt: boolean,
) {
  if (!hasEdit) return "no-edit";
  if (!expanded?.trim()) return "missing-contract";
  if (!local?.trim() || local !== expanded || !hasExcerpt) return "expand";
  return "local";
}
export function next(tier: Tier, action: Action | null) {
  if (!action || action === "defer")
    return tier === "Small" ? "expand" : "unresolved";
  return action;
}

type Origin = ReturnType<typeof route>;
type Decision = Action | "unresolved" | "invalid";
// Schedule by position, never by model-provided source paths. The callback
// validates the keyed transcript and returns null for a failed batch.
export async function schedule(
  origins: Origin[],
  order: number[],
  tiered: boolean,
  request: (ids: number[], tier: Tier) => Promise<Action[] | null>,
) {
  if (
    order.length !== origins.length ||
    order
      .slice()
      .sort((a, b) => a - b)
      .some((id, i) => id !== i)
  )
    throw Error("invalid order");
  const first: number[] = [],
    pending: number[] = [],
    final: Decision[] = [];
  for (const i of order) {
    const origin = origins[i];
    if (origin === "no-edit" || origin === "missing-contract")
      final[i] = "defer";
    else if (tiered && origin === "expand") pending.push(i);
    else first.push(i);
  }
  async function drain(queue: number[], tier: Tier) {
    while (queue.length) {
      const ids = queue.splice(0, 4);
      const actions = await request(ids.slice(), tier);
      const valid =
        actions?.length === ids.length &&
        actions.every((a) => ["approve", "reject", "defer"].includes(a));
      ids.forEach((id, k) => {
        const action = valid ? actions![k] : null;
        const result = tiered ? next(tier, action) : (action ?? "invalid");
        if (result === "expand") pending.push(id);
        else final[id] = result;
      });
    }
  }
  await drain(first, "Small");
  await drain(pending, strong);
  return final;
}

// Bind model input to the compiler-owned candidate. Quarantine inconsistent
// records instead of passing a stale or ambiguous suggestion into a model.
export function eligible(
  edit: { file: string; replacement: string } | null,
  evidence: {
    scope: string;
    search: string;
    passed: number;
    change: { file: string } | null;
    trials: { emit: boolean | null; replacement: string }[];
  },
) {
  if (
    !edit ||
    evidence.scope !== "bounded-whole-program-emit" ||
    evidence.search !== "unique" ||
    evidence.passed !== 1 ||
    evidence.change?.file !== edit.file
  )
    return false;
  if (evidence.trials.some((t) => t.emit !== true && t.emit !== false))
    return false;
  const success = evidence.trials.filter((t) => t.emit);
  return success.length === 1 && success[0].replacement === edit.replacement;
}
