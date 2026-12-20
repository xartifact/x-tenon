import { strict as assert } from "node:assert";
async function read(path: string) {
  return (await Bun.file(path).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
const base = await read("pi/results.jsonl");
const summaries = [];
for (const model of ["Plan", "Small"]) {
  const dir = model === "Plan" ? "pi" : "pi/small";
  const raw = await read(dir + "/results.jsonl"),
    scores = await read(dir + "/score.jsonl");
  for (const list of [base, raw, scores]) {
    assert.equal(list.length, 12);
    assert.equal(new Set(list.map((x) => x.id)).size, 12);
  }
  for (const r of raw) {
    const b = base.find((x) => x.id === r.id);
    assert.equal(r.provider, "x-herald");
    assert.equal(r.model, model);
    if (model === "Small") assert.equal(r.thinking, "high");
    for (const key of ["version", "question", "loaded", "skillHash"]) assert.equal(r[key], b[key]);
    assert.deepEqual(scores.find((s) => s.id === r.id).usage, r.usage);
  }
  for (const context of ["spec", "skill"])
    for (const policy of ["explicit", "default-read"]) {
      const get = (kind: string) => scores.find((s) => s.id === [kind, policy, context].join("/"));
      const write = get("write"),
        review = get("review"),
        project = get("project");
      const items = [write, review, project];
      const sum = (key: string) => items.reduce((n, x) => n + x.usage[key], 0);
      summaries.push({
        model,
        context,
        policy,
        strictBatches: items.filter((s) => s.strictJSON !== false).length,
        write: write.pass,
        review: review.pass,
        fragments: project.pass,
        runs: project.project?.runs?.length ?? 0,
        falseApprovals: review.unsafe + project.unsafe,
        blocked: write.upgradesRejected,
        input: sum("input") + sum("cacheRead") + sum("cacheWrite"),
        output: sum("output"),
      });
    }
}
console.log(JSON.stringify(summaries, null, 2));
