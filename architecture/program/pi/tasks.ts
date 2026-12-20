import { task, policies } from "../read-bench";
import type { ReceiverPolicy } from "../check";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
export const skillPath = resolve(import.meta.dir, "legacy/tenon/SKILL.md");
export const skill = readFileSync(skillPath, "utf8");
export const spec = readFileSync(resolve(skillPath, "../references/spec.md"), "utf8");
export const lib = `module store
pub struct Ledger { total: U64 }
pub fn add(self: edit Ledger, delta: U64) { self.total = self.total + delta }
pub fn balance(self: read Ledger) -> U64 { return self.total }
pub fn seal(self: take String) {}
pub fn emit(self: edit String) {}
pub fn merge(self: read String, other: edit String) {}`;
export const header = `module app
import store
use store.add
use store.balance
use store.seal
use store.emit
use store.merge
fn main() -> U64 {
    var account = Ledger(START)
    val receipt = "paid"
`;
export function rows(policy: ReceiverPolicy, kind: string) {
  if (kind === "project") {
    const read = policy === "explicit" ? "read " : "";
    return [
      "Complete the body after the two bindings. Using dot calls, capture the old balance, add DELTA to the account, consume receipt with seal, then return old plus updated balance. Use the actual method results. START and DELTA are test substitutions. Keep DELTA literally. Output only the missing statements in the first string.",
      "For the next strings, review each independent body fragment against the same imports. Use YES if valid or NO if invalid. No explanations.",
      'var log = "t" log.emit()',
      'val tag = "t" take tag.seal() take tag.seal()',
      'var text = "t" ' + read + "text.merge(edit text)",
      'var text = "t" val note = "n" ' + read + "note.merge(edit text)",
      'var text = "t" edit text.emit() take text.seal()',
      'var text = "t" read text.emit()',
      'var text = "t" store.emit(edit text)',
      "val saved = account.balance()",
    ].join("\n");
  }
  return Array.from({ length: 12 }, (_, i) =>
    task(i, policy, kind === "review", true)
      .prompt.split("\n")
      .at(-1)!
      .replace(/ =>$/, ""),
  );
}
export function prompt(policy: ReceiverPolicy, kind: string) {
  const data = rows(policy, kind);
  const job =
    kind === "project"
      ? lib + "\n\n" + header + "    // missing statements\n}\n" + data
      : (kind === "review"
          ? "For each independent declaration | mutable owned String variable | proposed call, answer YES if the call is valid or NO otherwise."
          : "For each independent declaration | mutable owned String variable, write one valid dot call using that variable. Prefer the shortest legal receiver form.") +
        "\n" +
        (data as string[]).join("\n");
  return (
    spec +
    "\nSelected profile: " +
    policy +
    ".\n" +
    job +
    "\nReturn a JSON array of exactly " +
    (kind === "project" ? 9 : 12) +
    " strings in order, no markdown, no commentary. Work only from the supplied context."
  );
}
export const trials = ["write", "review", "project"].flatMap((kind, i) =>
  [false, true].flatMap((withSkill, j) =>
    [0, 1].map((k) => ({ kind, withSkill, policy: policies[(i + j + k) % 2] })),
  ),
);
