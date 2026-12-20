import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { prompt } from "./trial";
export function repair(answer: string, diagnostic: string) {
  return (
    prompt +
    "\nYour previous answer failed the strict JSON reader.\n" +
    diagnostic +
    "\nReturn only the JSON object without Markdown. Preserve the Tenon code.\nPrevious answer:\n" +
    answer
  );
}
if (import.meta.main) {
  const [input, output] = Bun.argv.slice(2);
  if (!input || !output || (await Bun.file(output).exists()))
    throw Error("supply input and new output");
  const records = [];
  for (const line of (await Bun.file(input).text()).trim().split("\n")) {
    const row = JSON.parse(line);
    try {
      JSON.parse(row.answer);
    } catch (e) {
      const diagnostic = String(e);
      const question = repair(row.answer, diagnostic);
      const answer = await ask(question, skillPath);
      records.push(
        JSON.stringify({
          trial: row.trial,
          revision,
          diagnostic,
          question,
          ...answer,
        }),
      );
    }
  }
  await Bun.write(output, records.join("\n") + "\n");
}
