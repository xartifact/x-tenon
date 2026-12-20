import { compile } from "../check";
import { compile as branches } from "../narrowing/model";
import { build } from "../views/model";
import { tasks, prompt } from "./tasks";
import { strict as assert } from "node:assert";
export function decode(i: number, text: string) {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text);
  const patch = JSON.parse(fenced?.[1] ?? text);
  assert.deepEqual(Object.keys(patch).sort(), [...tasks[i].edit].sort());
  for (const key of tasks[i].edit)
    assert(typeof patch[key] === "string" && patch[key].startsWith("module " + key + "\n"));
  return {
    files: { ...tasks[i].files, ...patch } as { app: string; lib: string },
    strict: !fenced,
  };
}
export function diagnose(i: number, answer: string, legacy = false) {
  let data;
  try {
    data = decode(i, answer);
  } catch {
    return {
      code: "format",
      message: "Return the exact requested module keys and complete files as JSON.",
    };
  }
  const f = data.files;
  const c = i === 0 ? compile(f, "concise") : i === 1 ? build(f, "optional") : branches(f, !legacy);
  if (!c.accepted) return c.error;
  return data.strict ? null : { code: "format", message: "Remove Markdown and return JSON only." };
}
export function repair(i: number, answer: string, error: unknown, document?: string) {
  return prompt(
    i,
    "Previous submission:\n" +
      answer +
      "\nChecker feedback: " +
      JSON.stringify(error) +
      "\nRepair the submission within the original requirements.",
    document,
  );
}
