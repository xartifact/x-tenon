import {
  appendFileSync,
  readFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  route,
  thinking,
  checkRoute,
} from "../../../../architecture/program/pi/model";
import {
  revision,
  skillPath,
} from "../../../../architecture/program/frontend/tasks";
import assert from "node:assert/strict";
const file = join(import.meta.dir, "bounded.jsonl");
const maxCalls = 4,
  maxMs = 36000,
  requestMs = 12000,
  cap = 1024;
export function allowance(rows: any[]) {
  const ms = rows.reduce((s, r) => s + r.ms, 0);
  if (
    rows.length >= maxCalls ||
    ms >= maxMs ||
    rows.some((r) => ["overrun", "transport"].includes(r.result))
  )
    return 0;
  return Math.min(requestMs, maxMs - ms);
}
export function classify(
  elapsed: number,
  deadline: number,
  stop: string,
  output: number | null,
  responseCap = cap,
) {
  if (output !== null && output > responseCap) return "overrun";
  if (elapsed >= deadline) return "timeout";
  if (stop === "length") return "truncated";
  return stop === "stop" &&
    Number.isSafeInteger(output) &&
    output !== null &&
    output >= 0
    ? "ok"
    : "transport";
}
export async function run(prompt: string, deadline: number, limit = cap) {
  const cwd = mkdtempSync(join(tmpdir(), "tenon-budget-"));
  try {
    const start = performance.now();
    const proc = Bun.spawn(
      [
        "pi",
        ...route,
        "--thinking",
        thinking,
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
        "-e",
        join(import.meta.dir, "limit.ts"),
        "--skill",
        skillPath,
        "/skill:tenon " + prompt,
      ],
      {
        cwd,
        env: { ...process.env, TENON_RESPONSE_LIMIT: String(limit) },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    let killed = false;
    const timer = setTimeout(
      () => {
        killed = true;
        proc.kill("SIGKILL");
      },
      Math.max(1, deadline - (performance.now() - start)),
    );
    const [stdout, stderr, exit] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]).finally(() => clearTimeout(timer));
    const ms = Math.ceil(performance.now() - start);
    const messages = stdout.split("\n").flatMap((line) => {
      try {
        const e = JSON.parse(line);
        return e.type === "message_end" ? [e.message] : [];
      } catch {
        return [];
      }
    });
    const answers = messages.filter((m) => m.role === "assistant");
    const a = answers.at(-1);
    const loaded = JSON.stringify(
      messages.find((m) => m.role === "user") ?? {},
    ).includes("Use [Tenon SPEC]");
    const limits = Array.from(stderr.matchAll(/^tenon-limit=(\d+)$/gm), (m) =>
      Number(m[1]),
    );
    const valid =
      !exit &&
      answers.length === 1 &&
      loaded &&
      limits.length === 1 &&
      limits[0] <= limit;
    if (a) checkRoute(a);
    const usage = a?.usage
      ? {
          input: a.usage.input,
          cacheRead: a.usage.cacheRead,
          cacheWrite: a.usage.cacheWrite,
          output: a.usage.output,
        }
      : null;
    const result = killed
      ? "timeout"
      : usage?.output > limit
        ? "overrun"
        : valid
          ? classify(ms, deadline, a.stopReason, usage?.output ?? null, limit)
          : "transport";
    const answer =
      result === "ok"
        ? a.content
            .filter((b: any) => b.type === "text")
            .map((b: any) => b.text)
            .join("")
        : null;
    return {
      ms,
      loaded,
      limits,
      exit,
      result,
      usage,
      answer,
      stop: a?.stopReason ?? null,
      provider: a?.provider,
      model: a?.model,
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
if (import.meta.main) {
  const id = Bun.argv[2],
    prompt = await Bun.stdin.text();
  const hash = new Bun.CryptoHasher("sha256").update(prompt).digest("hex");
  const rows = existsSync(file)
    ? readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];
  const at = rows.findIndex((r) => r.id === id);
  const prefix = id.split("/")[0] + "/";
  const deadline = allowance(
    rows
      .slice(0, at < 0 ? rows.length : at)
      .filter((r) => r.id.startsWith(prefix)),
  );
  let r = rows[at];
  if (!deadline) {
    console.log(JSON.stringify({ result: "exhausted", answer: null }));
    process.exit(0);
  }
  if (!r) {
    assert(Bun.argv.includes("--live"), "missing " + id);
    r = {
      id,
      hash,
      revision,
      thinking,
      cap,
      deadline,
      ...(await run(prompt, deadline)),
    };
    appendFileSync(file, JSON.stringify(r) + "\n");
    console.error(id, r.result, r.ms, r.usage?.output);
  }
  assert.deepEqual(
    [r.hash, r.revision, r.thinking, r.cap, r.deadline],
    [hash, revision, thinking, cap, deadline],
  );
  if (r.result === "ok") {
    checkRoute(r);
    assert(
      r.loaded &&
        r.limits.length === 1 &&
        r.limits[0] <= cap &&
        r.usage.output <= cap &&
        r.ms < deadline &&
        r.stop === "stop",
    );
  } else assert.equal(r.answer, null);
  console.log(JSON.stringify(r));
}
