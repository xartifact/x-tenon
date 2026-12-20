import { prompt, tasks } from "./tasks";
import { build } from "../views/model";
export function decode(answer: string) {
  const fence = /^\s*```json\s*([\s\S]*?)\s*```\s*$/.exec(answer);
  return { strict: !fence, patch: JSON.parse(fence?.[1] ?? answer) };
}
export function feedback(i: number, answer: string) {
  const { strict, patch } = decode(answer);
  const result = build({ ...tasks[i].files, ...patch }, "optional");
  if (strict && result.accepted) return "";
  return (
    prompt(i) +
    "\nPrevious reply:\n" +
    answer +
    "\nChecker feedback: " +
    (strict ? "" : "Expected a JSON object without Markdown. ") +
    (result.accepted ? "" : JSON.stringify(result.error)) +
    "\nRepair your answer under the original constraints."
  );
}
