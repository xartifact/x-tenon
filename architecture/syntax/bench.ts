import { parse, shape, printFn, styles, Fault, type Style } from "./parse";
import { appendFileSync, existsSync } from "node:fs";
import { strict as assert } from "node:assert";

const examples = [
  "fn count(read data: Bytes) -> U64",
  "fn put(edit dst: Buffer, take src: Bytes)",
  "fn fetch(read map: Map, key: U64) -> Result<Item?, Fault>",
  "fn title(read item: Item) -> view String from item",
  "fn keep<T: Copy>(item: T) -> T",
];
const tasks = [
  ["version", "no parameters; returns U32", "fn version() -> U32"],
  ["sum", "x U64 and y U64 both by value; returns U64", "fn sum(x: U64, y: U64) -> U64"],
  ["length", "read bytes of type Bytes; returns U64", "fn length(read bytes: Bytes) -> U64"],
  ["reset", "edit state of type Buffer; no result", "fn reset(edit state: Buffer)"],
  ["enqueue", "take msg of type Message; no result", "fn enqueue(take msg: Message)"],
  [
    "rename",
    "edit user of type User, take name of type String; no result",
    "fn rename(edit user: User, take name: String)",
  ],
  [
    "search",
    "read db of type Database, id U64 by value; returns optional User",
    "fn search(read db: Database, id: U64) -> User?",
  ],
  [
    "open_file",
    "read path of type String; returns Result of File or IoError",
    "fn open_file(read path: String) -> Result<File, IoError>",
  ],
  [
    "get_user",
    "read db Database, id U64 by value; returns Result of optional User or LookupError",
    "fn get_user(read db: Database, id: U64) -> Result<User?, LookupError>",
  ],
  [
    "user_name",
    "read user User; returns a String view from user",
    "fn user_name(read user: User) -> view String from user",
  ],
  [
    "longer",
    "read a Bytes, read b Bytes; returns a Bytes view from a or b (use | between sources)",
    "fn longer(read a: Bytes, read b: Bytes) -> view Bytes from a | b",
  ],
  [
    "identity",
    "generic T constrained by Copy; value x of type T; returns T",
    "fn identity<T: Copy>(x: T) -> T",
  ],
];
function reformat(src: string, style: Style) {
  const f = parse(src, "prefix")[0];
  assert(f.kind === "fn");
  return printFn(f, style);
}
export function grade(src: string, style: Style, target: string) {
  try {
    const ds = parse(src, style);
    if (ds.length !== 1 || ds[0].kind !== "fn" || ds[0].body)
      return "expected exactly one signature without a body";
    const got = shape(ds[0]),
      want = shape(parse(target, "prefix")[0]);
    for (const key of Object.keys(want))
      if (JSON.stringify(Reflect.get(got, key)) !== JSON.stringify(Reflect.get(want, key)))
        return "mismatch in " + key;
    return "pass";
  } catch (e) {
    if (e instanceof Fault) return e.message + " at column " + e.report(src).column;
    throw e;
  }
}
async function post(path: string, body: object) {
  const res = await fetch("http://127.0.0.1:18716/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error(await res.text());
  return res.json();
}
const tokens = async (content: string) =>
  (await post("tokenize", { content, add_special: false })).tokens.length;
if (import.meta.main) {
  const repair = process.argv[3] === "repair";
  const out = process.argv[2] || "evidence/model.jsonl";
  assert(!existsSync(out));
  for (let i = 0; i < tasks.length; i++)
    for (let j = 0; j < 3; j++) {
      const style = styles[(i + j) % 3],
        [name, goal, target] = tasks[i];
      const example = examples.map((s) => reformat(s, style)).join("\n");
      const wrong = [
        "fn version() -> U64",
        "fn sum(x: U64, y: U32) -> U64",
        "fn length(take bytes: Bytes) -> U64",
        "fn reset(read state: Buffer)",
        "fn enqueue(read msg: Message)",
        "fn rename(read user: User, take name: String)",
        "fn search(read db: Database, id: U64) -> User",
        "fn open_file(read path: String) -> File",
        "fn get_user(read db: Database, id: U64) -> Result<User, LookupError>",
        "fn user_name(read user: User) -> String",
        "fn longer(read a: Bytes, read b: Bytes) -> view Bytes from a",
        "fn identity(x: U64) -> U64",
      ];
      const prompt =
        "Write exactly one Tenon function signature, no body, no markdown, no semicolon. Follow these examples exactly:\n" +
        example +
        (repair ? "\nCorrect this existing declaration: " + reformat(wrong[i], style) : "") +
        "\nFunction name: " +
        name +
        ". Parameters in order and result: " +
        goal +
        ". Reply with just the signature.";
      const tries = [];
      let feedback = "";
      for (let round = 0; round < 2; round++) {
        const q = prompt + feedback;
        const r = await post("v1/chat/completions", {
          model: "local",
          messages: [{ role: "user", content: q }],
          seed: 42,
          temperature: 0,
          max_tokens: 80,
          cache_prompt: false,
        });
        const answer = r.choices[0].message.content.trim();
        const result = grade(answer, style, target);
        tries.push({ answer, result, usage: r.usage });
        if (result === "pass") break;
        feedback =
          "\nPrevious response: " +
          answer +
          "\nChecker: " +
          result +
          ". Correct the signature only.";
      }
      const ref = reformat(target, style);
      appendFileSync(
        out,
        JSON.stringify({ style, name, prompt, target, ref, tokens: await tokens(ref), tries }) +
          "\n",
      );
    }
}
