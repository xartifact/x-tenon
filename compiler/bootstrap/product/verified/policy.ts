// Only the host may provide this grant and the CLI/workspace binding.
// The model is allowed to propose one operation, never CLI flags.
export type Grant = {
  snapshot: string;
  file: string;
  byte: number;
  operation: string;
  candidate: string;
  destination: string;
};
type Preview = {
  snapshot: string;
  plan: {
    candidate: string;
    preservation: {
      rule: string;
      verified: boolean;
      facts?: {
        functions: number;
        input: string;
        effects: string;
        migratedCalls: number;
      };
    };
  };
};
export type Scope = {
  input: "U64" | "read Bytes";
  maxFunctions: number;
  maxMigratedCalls: number;
};
function within(n: number, limit: number) {
  return (
    Number.isSafeInteger(n) &&
    Number.isSafeInteger(limit) &&
    n >= 0 &&
    n <= limit
  );
}
// The host supplies the preview from its own CLI invocation and sets the
// permitted scope. The model cannot assert approval or widen that scope.
function bodyOperation(grant: Grant, preview?: Preview, scope?: Scope) {
  if (
    !scope ||
    !preview ||
    preview.snapshot !== grant.snapshot ||
    preview.plan?.candidate !== grant.candidate
  )
    return null;
  const proof = preview.plan.preservation,
    facts = proof?.facts;
  if (
    proof?.verified !== true ||
    proof.rule !== "closed-body-v1" ||
    !facts ||
    facts.input !== scope.input ||
    facts.effects !== "read-only" ||
    !within(facts.functions, scope.maxFunctions) ||
    facts.functions === 0 ||
    !within(facts.migratedCalls, scope.maxMigratedCalls)
  )
    return null;
  const unary = /^(EXTRACT|MOVE) ([a-z][a-zA-Z0-9_]*)$/.exec(grant.operation);
  if (unary) return ["--" + unary[1].toLowerCase(), unary[2]];
  const add = /^ADD-PARAM ([a-z][a-zA-Z0-9_]*) (0|[1-9][0-9]{0,18})$/.exec(
    grant.operation,
  );
  return add ? ["--add-param", add[1], add[2]] : null;
}
export function authorized(
  grant: Grant | null,
  request: Grant,
  preview?: Preview,
  scope?: Scope,
) {
  if (
    !grant ||
    grant.snapshot !== request.snapshot ||
    grant.file !== request.file ||
    grant.byte !== request.byte ||
    grant.operation !== request.operation ||
    grant.candidate !== request.candidate ||
    grant.destination !== request.destination
  )
    return null;
  const { snapshot, file, byte, operation, candidate, destination } = grant;
  const swap = /^SWAP ([1-9][0-9]*) ([1-9][0-9]*)$/.exec(operation);
  const rename = /^RENAME ([a-z][a-zA-Z0-9_]*)$/.exec(operation);
  const op =
    swap && +swap[1] < +swap[2]
      ? ["--swap", swap[1], swap[2]]
      : rename
        ? ["--rename", rename[1]]
        : bodyOperation(grant, preview, scope);
  if (
    !op ||
    !/^[a-f0-9]{64}$/.test(snapshot) ||
    !/^[a-f0-9]{64}$/.test(candidate) ||
    !Number.isSafeInteger(byte) ||
    byte < 0 ||
    !file ||
    !destination
  )
    return null;
  return [
    "--at",
    file,
    String(byte),
    ...op,
    "--expect-snapshot",
    snapshot,
    "--candidate",
    candidate,
    "--publish",
    destination,
    "--require-proof",
  ];
}
