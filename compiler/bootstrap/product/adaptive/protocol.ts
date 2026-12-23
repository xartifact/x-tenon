import { hash } from "../behavior/probes";
import type { Action } from "../review/decisions";

// A short tag correlates decisions inside a host-owned request. Never accept
// a tag as the CLI's edit ID or use it to look up a ticket across requests.
export function batch(evidence: unknown[]) {
  if (!evidence.length || evidence.length > 4) throw Error("batch size");
  const digest = hash(JSON.stringify(evidence));
  const tags = evidence.map(
    (_, i) => String(i + 1) + hash(digest + "/" + i).slice(0, 5),
  );
  const data = evidence.map((item, i) => ({ tag: tags[i], item }));
  function parse(answer: string): Action[] | null {
    const fields = answer.trim().split(" ");
    if (fields.length !== tags.length) return null;
    const actions: Action[] = [];
    for (const [i, tag] of tags.entries()) {
      const word = fields[i];
      if (word === tag + "A") actions.push("approve");
      else if (word === tag + "R") actions.push("reject");
      else if (word === tag + "D") actions.push("defer");
      else return null;
    }
    return actions;
  }
  return { data, parse };
}
export const instruction = [
  "Review independent Tenon bootstrap repairs. Sources start at line 1 and may end at line 20. C emission alone does not establish intent. No tools.",
  "A = approve if the edit meets the requirement. R = reject if it violates it. D = defer when evidence or the edit is missing.",
  "Reply with one line only. Copy each tag followed immediately by its decision letter, in order, separated by single spaces. Example for tags 1abcde and 2fedcb: 1abcdeA 2fedcbR",
].join("\n");
