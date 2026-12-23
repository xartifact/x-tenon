import assert from "node:assert/strict";
import { join } from "node:path";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  statSync,
  appendFileSync,
  existsSync,
} from "node:fs";
import { Lab, files, original, hash } from "../behavior/probes";
import { pack } from "../cross/fixtures";
import { openTrial } from "../cross/model";
import { authorized } from "../verified/policy";
const controlled = Bun.argv.includes("--controlled");
const path = (name: string) =>
  join(import.meta.dir, (controlled ? "controlled-" : "") + name);
const { request } = openTrial(path("raw.jsonl"));
const live = Bun.argv.includes("--live");
const cases = [
  { file: 10, name: "offset", goal: "four times its input" },
  { file: 9, name: "slot", goal: "twenty-four times its input" },
  { file: 9, name: "frameAt", goal: "64 plus sixteen times its input" },
];
const base = new Lab();
base.put(original);
const golden = base.emit();
base.close();
assert.ok(golden);
const known = new Map<string, any>();
if (existsSync(path("time.jsonl")))
  for (const line of readFileSync(path("time.jsonl"), "utf8")
    .trim()
    .split("\n")) {
    const x = JSON.parse(line);
    known.set(x.id, x);
  }
async function trial(t: number, round: number, cached: boolean) {
  const id = [t, round, cached ? "summary" : "full"].join("/");
  const l = new Lab(),
    cache = join(l.dir, "cache");
  mkdirSync(cache, { mode: 0o700 });
  const clock: any = { id };
  const timed = (key: string, fn: () => any) => {
    const start = performance.now();
    const result = fn();
    clock[key] = Math.round((performance.now() - start) * 100) / 100;
    return result;
  };
  const env: any = { PATH: "" };
  if (cached) Object.assign(env, { TENON_FACTS: "1", TENON_CACHE: cache });
  function cli(args: string[], dir = l.dir) {
    const r = Bun.spawnSync([l.cli, ...args], {
      cwd: dir,
      env: controlled && args[0] === "build" ? { PATH: "" } : env,
      timeout: 20000,
    });
    assert.equal(r.exitCode, 0, r.stdout.toString() + r.stderr.toString());
    return r.stdout;
  }
  try {
    const cmd = ["refactor", ...files, "--entry", "emit.start"];
    const src = original.slice();
    const helper = "isolatedIndex";
    const choices = cases.map(({ file, name }, i) => {
      const at = Buffer.byteLength(src[file].split("fn " + name + "(")[0]) + 3;
      return { file: files[file], byte: at, name, i };
    });
    const preview = () =>
      choices.map(({ file, byte }) => {
        const p = JSON.parse(
          cli([
            ...cmd,
            "--at",
            file,
            String(byte),
            "--extract",
            helper,
          ]).toString(),
        );
        assert.equal(p.plan.preservation.verified, true);
        return p;
      });
    l.put(src);
    const old = timed("initial", preview);
    src[0] += "\nfn localRevision()->U64{return " + round + "}\n";
    l.put(src);
    const plans = timed("preview", preview);
    const order = [0, 1, 2].map((i) => (i + round) % 3);
    const context = order.map((i) => {
      const c = choices[i],
        p = plans[i],
        proof = p.plan.preservation;
      assert.notEqual(p.snapshot, old[i].snapshot);
      if (cached) {
        assert.equal(old[i].plan.preservation.reuse.functions, 0);
        assert.equal(proof.reuse.functions, 1);
      }
      const common = {
        function: c.name,
        file: c.file,
        verified: proof.verified,
        facts: proof.facts,
      };
      return cached
        ? { ...common, body: p.plan.edits[0].expected }
        : { ...common, edits: p.plan.edits };
    });
    const prompt = [
      "Tenon compiler maintenance. A separate lexer change landed. Choose the one current verified extraction that moves the computation of " +
        cases[t].goal +
        " into a private helper named " +
        helper +
        ". Preserve behavior. All three plans were generated for that helper. Return only the chosen function name, or DEFER if uncertain. No tools.",
      JSON.stringify(context),
    ].join("\n");
    const question = controlled
      ? prompt.replace(
          "Return only the chosen function name, or DEFER if uncertain.",
          "Respond with the 1-based index of the chosen entry in this JSON array. Reply 0 if uncertain.",
        ) +
        "\nMachine protocol. Return exactly one character from 0123. No Markdown or explanation."
      : prompt;
    const r = await request(id, question, true);
    const answer = r.answer?.trim() ?? "";
    const selected = controlled
      ? /^[123]$/.test(answer)
        ? choices[order[Number(answer) - 1]]
        : undefined
      : choices.find((c) => c.name === answer);
    let pass = false;
    if (selected?.i === t) {
      const p = plans[t];
      const grant = {
        file: selected.file,
        byte: selected.byte,
        snapshot: p.snapshot,
        candidate: p.plan.candidate,
        operation: "EXTRACT " + helper,
        destination: "out",
      };
      const flags = authorized(grant, grant, p, {
        input: "U64",
        maxFunctions: 1,
        maxMigratedCalls: 0,
      });
      assert.ok(flags);
      timed("publish", () => cli([...cmd, ...flags]));
      const dir = join(l.dir, "out");
      timed("build", () => cli(["build", "--locked", "-o", "compiler"], dir));
      writeFileSync(join(l.dir, "original.pack"), pack(original));
      const out = timed("regenerate", () =>
        l.run(join(dir, "compiler"), "original.pack", "emit"),
      );
      pass = out.exitCode === 0 && hash(out.stdout) === golden;
      assert.ok(pass);
    }
    const stats = readdirSync(cache).map((f) => statSync(join(cache, f)));
    clock.bytes = stats.reduce((s, x) => s + x.size, 0);
    clock.allocated = stats.reduce((s, x) => s + x.blocks * 512, 0);
    if (live && !known.has(id))
      appendFileSync(path("time.jsonl"), JSON.stringify(clock) + "\n");
    console.log(
      JSON.stringify({
        id,
        pass,
        hits: cached ? 3 : 0,
        cache: clock.bytes,
        answer: r.answer,
        timeout: r.timeout ?? false,
      }),
    );
  } finally {
    l.close();
  }
}
for (let round = 1; round <= 3; round++)
  for (let t = 0; t < 3; t++) {
    const first = (t + round) % 2 === 1;
    await trial(t, round, first);
    await trial(t, round, !first);
  }
