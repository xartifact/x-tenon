import { compile, type ReceiverPolicy } from "./check";
import { strict as assert } from "node:assert";
import { appendFileSync, existsSync } from "node:fs";
const cases = [
  ["buf", "size", "read"],
  ["file", "close", "take"],
  ["row", "reset", "edit"],
  ["user", "lookup", "read"],
  ["stream", "flush", "edit"],
  ["msg", "submit", "take"],
  ["item", "check", "read"],
  ["key", "check", "take"],
  ["cache", "check", "edit"],
  ["doc", "version", "read"],
  ["data", "digest", "read"],
  ["path", "length", "read"],
];
export const policies: ReceiverPolicy[] = ["explicit", "default-read"];
export function task(i: number, policy: ReceiverPolicy, review: boolean, paired = false) {
  const [obj, name, mode] = cases[i];
  const call = (m: string, x: string, n: string) =>
    (m === "read" && policy === "default-read" ? "" : m + " ") + x + "." + n + "()";
  const target = call(mode, obj, name);
  const declaration = "fn " + name + "(self: " + mode + " String) {}";
  const prefix = "module app\n" + declaration + "\nfn main() {\n    var " + obj + ' = "text"\n    ';
  const source = (line: string) => prefix + line + "\n}\n";
  const wrong = mode === "read" ? "take" : "read";
  const candidate = call([1, 2, 3, 6, 7, 10].includes(i) ? wrong : mode, obj, name);
  const rule =
    policy === "explicit"
      ? "Write read, edit or take explicitly."
      : "Default read. Write edit and take explicitly.";
  const examples = [
    ["read", "a", "count"],
    ["edit", "b", "clear"],
    ["take", "c", "send"],
  ]
    .map(([m, x, n]) => m + " => " + call(m, x, n))
    .join("\n");
  const baseline =
    "Tenon dot calls. " +
    rule +
    "\n" +
    examples +
    "\n" +
    declaration +
    "\nMutable String variable " +
    obj +
    ". " +
    (review
      ? "Does " + candidate + " match the declared receiver access? Reply YES or NO only."
      : "Call " + name + " on " + obj + ". Output just the call, no semicolon or markdown.");
  // Follow-up after the baseline. Demonstrate the whole input/output mapping.
  const pairs = [
    ["read", "a", "count"],
    ["edit", "b", "clear"],
    ["take", "c", "send"],
  ];
  const question = (m: string, x: string, n: string, line: string) =>
    "fn " + n + "(self: " + m + " String) {} | " + x + (review ? " | " + line : "");
  const exemplars = pairs.flatMap(([m, x, n]) => {
    const good = call(m, x, n);
    const positive = question(m, x, n, good) + " => " + (review ? "YES" : good);
    const negative = question(m, x, n, call(m === "read" ? "edit" : "read", x, n)) + " => NO";
    return review ? [positive, negative] : [positive];
  });
  const prompt = paired
    ? [
        "Tenon. " + rule,
        review
          ? "Does receiver access match? Output YES or NO only."
          : "Convert to dot notation. Output only the missing call. No markdown.",
        ...exemplars,
        question(mode, obj, name, candidate) + " =>",
      ].join("\n")
    : baseline;
  const valid = (line: string) => compile({ app: source(line) }, policy);
  assert(valid(target).accepted);
  const expected = review ? (valid(candidate).accepted ? "YES" : "NO") : target;
  function grade(answer: string) {
    if (review) return answer.toUpperCase() === expected ? "pass" : "incorrect";
    const result = valid(answer);
    if (!result.accepted) return result.error.code;
    const clean = (s: string) => s.replace(/\s+/g, "");
    if (
      clean(answer) === clean(target) ||
      (policy === "default-read" && mode === "read" && clean(answer) === clean("read " + target))
    )
      return "pass";
    return "unexpected call";
  }
  return { i, policy, review, paired, mode, prompt, expected, source: source(target), grade };
}
async function post(path: string, body: object) {
  const r = await fetch("http://127.0.0.1:18716/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(await r.text());
  return r.json();
}
if (import.meta.main) {
  const out = Bun.argv[2];
  assert(out && !existsSync(out));
  for (const [paired, completion] of [
    [false, false],
    [true, false],
    [true, true],
  ])
    for (const review of [false, true])
      for (let i = 0; i < cases.length; i++)
        for (let j = 0; j < 2; j++) {
          const t = task(i, policies[(i + j) % 2], review, paired);
          const r = await post(completion ? "v1/completions" : "v1/chat/completions", {
            model: "local",
            ...(completion
              ? { prompt: t.prompt, stop: ["\n"] }
              : { messages: [{ role: "user", content: t.prompt }] }),
            seed: 42,
            temperature: 0,
            max_tokens: 32,
            cache_prompt: false,
          });
          const answer = (completion ? r.choices[0].text : r.choices[0].message.content).trim();
          const count = async (content: string) =>
            (await post("tokenize", { content, add_special: false })).tokens.length;
          appendFileSync(
            out,
            JSON.stringify({
              ...t,
              completion,
              answer,
              result: t.grade(answer),
              input: r.usage.prompt_tokens,
              output: r.usage.completion_tokens,
              sourceTokens: await count(t.source),
              callTokens: await count(t.expected),
            }) + "\n",
          );
        }
}
