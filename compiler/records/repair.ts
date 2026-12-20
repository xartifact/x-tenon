import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { prompt, source } from "./trial";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
export const repair = (answer: string, error: unknown) =>
  prompt +
  "\nYour submission failed tenon check. Each file must contain exactly one module. relay is already supplied separately. Return only the two requested files as strict JSON.\n" +
  JSON.stringify(error) +
  "\nPrevious answer:\n" +
  answer;
export function check(cli: string, answer: string) {
  const cwd = mkdtempSync(join(tmpdir(), "tenon-check-"));
  try {
    const files = { ...JSON.parse(answer), relay: source("relay") };
    for (const name of ["stream", "relay", "reader"])
      writeFileSync(join(cwd, name), files[name]);
    const p = Bun.spawnSync([cli, "check", "stream", "relay", "reader"], {
      cwd,
      env: { PATH: "" },
    });
    return JSON.parse(p.stdout.toString());
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
if (import.meta.main) {
  const [input, output] = Bun.argv.slice(2);
  if (!input || !output || (await Bun.file(output).exists()))
    throw Error("supply input and new output");
  const fixes = [];
  for (const line of (await Bun.file(input).text()).trim().split("\n")) {
    const row = JSON.parse(line);
    const report = check(resolve("target/debug/tenon"), row.answer);
    console.log(row.trial, report.status, report.error);
    if (report.status === "ok") continue;
    const diagnostic = { file: report.file, error: report.error };
    const question = repair(row.answer, diagnostic);
    fixes.push(
      JSON.stringify({
        trial: row.trial,
        revision,
        diagnostic,
        question,
        ...(await ask(question, skillPath)),
      }),
    );
  }
  await Bun.write(output, fixes.join("\n") + "\n");
}
