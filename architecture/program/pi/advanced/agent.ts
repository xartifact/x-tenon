import { route, checkRoute, thinking as defaultThinking } from "../model";
import { skillPath } from "../tasks";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export async function ask(question: string, selectedSkill = skillPath, timeoutMs = 0, tier: "Small" | "Plan" = "Small") {
  const cwd = mkdtempSync(join(tmpdir(), "tenon-small-"));
  try {
    const command = [
      "pi",
      ...(tier === "Small" ? route : ["--provider", "x-herald", "--model", tier]),
      "--thinking",
      defaultThinking,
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
      "--skill",
      selectedSkill,
      "/skill:tenon " + question,
    ];
    const proc = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe" });
    let timedOut = false;
    const timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs) : undefined;
    const [stdout, stderr, status] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]).finally(() => clearTimeout(timer));
    if (timedOut) throw Error("pi timed out after " + timeoutMs + " ms");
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
    if (
      selectedSkill !== skillPath &&
      (!user.includes("Use [Tenon SPEC]") ||
        !user.includes(JSON.stringify(question.trim()).slice(1, -1)))
    )
      throw Error("Missing draft or project skill");
    if (status || !answer || answer.stopReason !== "stop" || !loaded) {
      console.error({
        status,
        loaded,
        roles: messages.map((m) => m.role),
        reason: answer?.stopReason,
        error: answer?.errorMessage?.slice(0, 200),
        stderr: stderr.slice(0, 220),
      });
      throw Error("pi transport or skill failure");
    }
    const { provider, model, usage } = answer;
    if (tier === "Small") checkRoute(answer);
    else if (provider !== "x-herald" || model !== tier) throw Error("Unexpected escalation route");
    return {
      provider,
      model,
      loaded,
      thinking: defaultThinking,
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
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
