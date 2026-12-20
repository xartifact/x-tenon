import { compile } from "./check";

// Compare enum membership by qualified function and error type, never by unstable offsets.
export function reviewFailures(
  before: Record<string, string>,
  after: Record<string, string>,
  policy: import("./check").ReceiverPolicy = "default-read",
) {
  const old = compile(before, policy);
  if (!old.accepted) return { valid: false, snapshot: "before", error: old.error };
  const next = compile(after, policy);
  if (!next.accepted) return { valid: false, snapshot: "after", error: next.error };
  const prior = new Map(old.reports.map((r) => [r.fn, r]));
  const changes = [];
  const leftRegistry = old.plan.registry,
    rightRegistry = next.plan.registry;
  for (const id of new Set([...leftRegistry.keys(), ...rightRegistry.keys()])) {
    const a = leftRegistry.get(id),
      b = rightRegistry.get(id);
    const shape = (w: typeof a) =>
      w && [w.type, Object.entries(w.choices).sort(([a], [b]) => a.localeCompare(b))];
    if (JSON.stringify(shape(a)) === JSON.stringify(shape(b))) continue;
    const users = new Set(
      [...old.reports, ...next.reports].filter((r) => r.protocolUses.includes(id)).map((r) => r.fn),
    );
    changes.push({
      kind: "implementation",
      id,
      before: a ?? null,
      after: b ?? null,
      users: [...users].sort(),
    });
  }
  for (const current of next.reports) {
    const prev = prior.get(current.fn);
    if (!prev) continue;
    const targets = (r: typeof current) =>
      r.bindings.map(({ at, implicit, ...binding }) => binding);
    if (JSON.stringify(targets(prev)) !== JSON.stringify(targets(current)))
      changes.push({
        kind: "receiver_binding",
        fn: current.fn,
        before: targets(prev),
        after: targets(current),
      });
    const modes = (r: typeof current) => r.accesses?.map(({ at, implicit, ...access }) => access);
    if (JSON.stringify(modes(prev)) !== JSON.stringify(modes(current)))
      changes.push({
        kind: "argument_access",
        fn: current.fn,
        before: modes(prev),
        after: modes(current),
      });
    const a = prev.errorContract,
      b = current.errorContract;
    if (
      a?.type !== b?.type ||
      a?.variants.length !== b?.variants.length ||
      a?.variants.some((v) => !b?.variants.includes(v))
    )
      changes.push({ kind: "contract", fn: current.fn, before: a, after: b });
    if (JSON.stringify(a?.payloads ?? null) !== JSON.stringify(b?.payloads ?? null))
      changes.push({ kind: "payload", fn: current.fn, before: a?.payloads, after: b?.payloads });
    // A semantic remap can leave both the input and output signatures unchanged.
    const rules = (r: typeof current) =>
      new Map(r.conversions.map((c) => [c.from + ":" + c.to, c] as const));
    const left = rules(prev),
      right = rules(current);
    for (const key of new Set([...left.keys(), ...right.keys()])) {
      const before = left.get(key),
        after = right.get(key);
      const names = new Set([
        ...Object.keys(before?.cases ?? {}),
        ...Object.keys(after?.cases ?? {}),
      ]);
      const cases = [...names]
        .sort()
        .filter((n) => before?.cases[n] !== after?.cases[n])
        .map((n) => ({
          source: n,
          before: before?.cases[n] ?? null,
          after: after?.cases[n] ?? null,
        }));
      if (cases.length || before?.kind !== after?.kind)
        changes.push({ kind: "conversion", fn: current.fn, rule: key, cases });
    }
    for (const handler of current.catches) {
      const previous = prev.catches.find((h) => h.type === handler.type);
      if (!previous) continue;
      const added = handler.variants.filter((v) => !previous.variants.includes(v));
      if (added.length)
        changes.push({
          kind: "wider_catch",
          fn: current.fn,
          file: current.file,
          at: handler.at,
          type: handler.type,
          added,
        });
    }
  }
  return { valid: true, changes };
}
if (import.meta.main) {
  const [base, candidate, ...shared] = Bun.argv.slice(2);
  if (!candidate) throw Error("usage: bun review.ts before.tenon after.tenon [shared.tenon ...]");
  const files: Record<string, string> = Object.create(null);
  for (const file of shared) files[file] = await Bun.file(file).text();
  const r = reviewFailures(
    { ...files, [base]: await Bun.file(base).text() },
    { ...files, [candidate]: await Bun.file(candidate).text() },
  );
  console.log(JSON.stringify(r, null, 2));
  if (!r.valid) process.exitCode = 1;
}
