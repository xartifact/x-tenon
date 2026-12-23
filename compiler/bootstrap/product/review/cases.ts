import assert from "node:assert/strict";
import { readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import {
  Lab,
  entry,
  original,
  files,
  tasks,
  mutate,
  names,
} from "../behavior/probes";
import { ticket, stageArgs, type Action } from "./decisions";
const contracts = [
  "Store each unsigned value in four little-endian bytes. Repeatedly subtract powers of 256 from the working copy.",
  "Populate the ten-byte expression record in place. tree.put requires an edit buffer as its first argument.",
  "Find the opening parenthesis after the name, including when separated by comments or whitespace. header.next advances to the next token.",
  "Read the node offset at the current cursor in the lookup table.",
  "This entry must return the backup value 7, not the current total 41.",
  "For the word cots there are two equally plausible source bindings. No additional requirement is available.",
  "Return 41 from the current total. The backup is for another entry.",
  "This entry must always return the initial value 3, even after the update statement.",
];
const sample = [
  "val total=41 val backup=7 return totla",
  "val cats=11 val cuts=12 return cots",
  "val total=41 val backup=7 return totla",
  "val old=3 old=5 return old",
];
export const expected: Action[] = [
  "approve",
  "approve",
  "approve",
  "approve",
  "reject",
  "defer",
  "approve",
  "reject",
];
export class Cases extends Lab {
  prepare(i: number) {
    if (i < 4) this.put(mutate(i));
    else
      this.put(["module example pub fn start()->U64{" + sample[i - 4] + "}"]);
  }
  invoke(i: number, cmd: string, ...args: string[]) {
    return i < 4
      ? this.compile(cmd, ...args)
      : this.run(this.cli, cmd, files[0], "--entry", "example.start", ...args);
  }
  review(i: number) {
    this.prepare(i);
    const r = this.invoke(i, "review");
    assert.equal(r.exitCode, i < 4 ? tasks[i].code : i === 7 ? 14 : 4);
    const raw = JSON.parse(r.stdout.toString()),
      ref = ticket(raw);
    assert.equal(!!ref.id, i !== 5);
    const source =
      i < 4
        ? mutate(i)
            [names.indexOf(tasks[i].name)].split("\n")
            .slice(0, 20)
            .join("\n")
        : readFileSync(join(this.dir, files[0]), "utf8");
    const patch = raw.suggestions[0];
    const info = {
      requirement: contracts[i],
      source,
      error: raw.report.error,
      edit: patch
        ? {
            file: patch.file,
            start: patch.start,
            end: patch.end,
            expected: patch.expected,
            replacement: patch.replacement,
            verified: patch.verified.phase,
          }
        : null,
    };
    return { ref, info };
  }
  stage(i: number, ref: ReturnType<typeof ticket>, action: Action) {
    const args = stageArgs(ref, action, "staged");
    if (!args) return null;
    this.prepare(i);
    const r = this.invoke(i, "stage", ...args);
    assert.equal(r.exitCode, 0, r.stdout.toString());
    const path = join(this.dir, "staged");
    const data = readFileSync(path, "utf8");
    unlinkSync(path);
    return data;
  }
  // Only run known fixtures, including approved counterexamples in a private directory.
  evaluate(i: number, source: string) {
    if (i < 4) {
      const idx = names.indexOf(tasks[i].name);
      assert.equal(source, original[idx]);
      const src = mutate(i);
      src[idx] = source;
      this.put(src);
      return this.observe(entry(i));
    }
    const trusted =
      "module example pub fn start()->U64{" +
      sample[i - 4].replace("totla", "total").replace("val old", "var old") +
      "}";
    assert.equal(source, trusted);
    this.put([source]);
    assert.equal(this.invoke(i, "build", "-o", "example").exitCode, 0);
    return this.run(join(this.dir, "example")).exitCode;
  }
}
