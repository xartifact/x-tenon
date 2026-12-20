import { route, checkRoute, thinking as defaultThinking } from "./model";
import { trials, prompt, skillPath, skill } from "./tasks";
import { mkdtempSync, rmSync, appendFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
const out = Bun.argv[2];
if (!out) throw Error("supply a new output jsonl file");
const thinking = Bun.argv[3] ?? defaultThinking;
if (thinking && !["low", "medium", "high", "xhigh"].includes(thinking))
  throw Error("optional third argument must be a thinking level");
const completed = new Set<string>();
if (existsSync(out)) {
  for (const line of readFileSync(out, "utf8").trim().split("\n").filter(Boolean)) {
    const r = JSON.parse(line);
    checkRoute(r);
    if (
      r.thinking !== thinking ||
      r.question !== prompt(r.policy, r.kind) ||
      r.skillHash !== (r.withSkill ? createHash("sha256").update(skill).digest("hex") : null) ||
      completed.has(r.id)
    )
      throw Error(
        "different thinking level, spec, skill or duplicate trial. Use a new output file",
      );
    completed.add(r.id);
  }
}
const cwd = mkdtempSync(join(tmpdir(), "tenon-pi-"));
const version = (await new Response(Bun.spawn(["pi", "--version"], { cwd }).stdout).text()).trim();
try {
  for (const [i, t] of trials.entries()) {
    const id = [t.kind, t.policy, t.withSkill ? "skill" : "spec"].join("/");
    if (completed.has(id)) continue;
    const question = prompt(t.policy, t.kind);
    const command = [
      "pi",
      ...route,
      ...(thinking ? ["--thinking", thinking] : []),
      "-p",
      "--mode",
      "json",
      "--no-session",
      "--no-tools",
      "--no-mcp",
      "--no-context-files",
      "--no-skills",
      "--no-prompt-templates",
      "--no-approve",
      ...(t.withSkill ? ["--skill", skillPath] : []),
      (t.withSkill ? "/skill:tenon " : "") + question,
    ];
    const proc = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe" });
    const [stdout, stderr, status] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    const events = stdout.split("\n").flatMap((s) => {
      try {
        return [JSON.parse(s)];
      } catch {
        return [];
      }
    });
    const messages = events.filter((e) => e.type === "message_end").map((e) => e.message);
    const answer = messages.findLast((m) => m.role === "assistant");
    const user = JSON.stringify(messages.find((m) => m.role === "user") ?? {});
    const loaded = user.includes("Track places through the surrounding statements");
    if (status || !answer || answer.stopReason !== "stop" || loaded !== t.withSkill) {
      console.error({
        id,
        status,
        loaded,
        roles: messages.map((m) => m.role),
        reason: answer?.stopReason,
        error: answer?.errorMessage?.slice(0, 200),
        stderr: stderr.slice(0, 220),
      });
      process.exitCode = 1;
      break;
    }
    checkRoute(answer);
    const { provider, model, usage } = answer;
    const result = {
      id,
      ...t,
      version,
      ...(thinking ? { thinking } : {}),
      provider,
      model,
      loaded,
      question,
      skillHash: loaded ? createHash("sha256").update(skill).digest("hex") : null,
      answer: answer.content
        .filter((c: any) => c.type === "text")
        .map((c: any) => c.text)
        .join(""),
      usage: {
        input: usage.input,
        cacheRead: usage.cacheRead,
        cacheWrite: usage.cacheWrite,
        output: usage.output,
      },
    };
    appendFileSync(out, JSON.stringify(result) + "\n");
    console.log(i, id, provider, model, loaded, result.answer.length);
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
