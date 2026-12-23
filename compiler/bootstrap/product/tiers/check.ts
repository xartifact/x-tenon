import assert from "node:assert/strict";
import { Cases, expected } from "../review/cases";
import { ticket } from "../review/decisions";
import { files, hash, mutate } from "../behavior/probes";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export function inspect(lab: Cases, i: number) {
  const item = lab.review(i);
  const legacy = JSON.parse(lab.invoke(i, "review").stdout.toString());
  const { evidence, ...report } = JSON.parse(
    lab.invoke(i, "review", "--evidence").stdout.toString(),
  );
  assert.deepEqual(report, legacy);
  assert.deepEqual(ticket(report), item.ref);
  assert.equal(evidence.intentVerified, false);
  assert.equal(evidence.search, i === 5 ? "ambiguous" : "unique");
  assert.equal(evidence.passed, i === 5 ? 2 : 1);
  const patch = report.suggestions[0];
  if (patch) {
    const { excerpt, after, byteColumn, file } = evidence.change;
    const line = Buffer.from(excerpt),
      pos = byteColumn - 1;
    assert.equal(file, patch.file);
    assert.equal(
      Buffer.concat([
        line.subarray(0, pos),
        Buffer.from(patch.replacement),
        line.subarray(pos + patch.end - patch.start),
      ]).toString(),
      after,
    );
    assert.deepEqual(
      evidence.trials.filter((t) => t.emit).map((t) => t.replacement),
      [patch.replacement],
    );
  } else assert.equal(evidence.change, null);
  return { ...item, evidence, patch };
}
if (import.meta.main) {
  const lab = new Cases();
  try {
    for (const i of expected.keys()) {
      const { evidence, patch } = inspect(lab, i);
      const input =
        i < 4 ? mutate(i) : [readFileSync(join(lab.dir, files[0]), "utf8")];
      const index = patch ? files.indexOf(patch.file) : 0;
      const bytes = Buffer.from(input[index]);
      const start = patch?.start ?? bytes.indexOf("cots"),
        end = patch?.end ?? start + 4;
      for (const trial of evidence.trials) {
        const src = input.slice();
        src[index] = Buffer.concat([
          bytes.subarray(0, start),
          Buffer.from(trial.replacement),
          bytes.subarray(end),
        ]).toString();
        lab.put(src);
        const r = lab.invoke(i, "emit", "-o", "independent.c");
        assert.equal(r.exitCode === 0, trial.emit);
        if (patch && trial.emit)
          assert.equal(
            hash(readFileSync(join(lab.dir, "independent.c"))),
            patch.verified.cSha256,
          );
      }
      console.log(i, evidence.risk, evidence.search, evidence.trials.length);
    }
    for (const padding of ["", " ".repeat(520)]) {
      const line = padding + 'val total=41 return totla} // 中文 "quoted"';
      const src = "module example pub fn start()->U64{\n" + line + "\n";
      lab.put([src]);
      const r = lab.invoke(4, "review", "--evidence");
      assert.equal(r.exitCode, 4);
      const { evidence } = JSON.parse(r.stdout.toString());
      assert.equal(evidence.change.line, 2);
      assert.equal(
        evidence.change.after,
        padding ? null : line.replace("totla", "total"),
      );
      assert.equal(evidence.change.excerpt, padding ? null : line);
    }
  } finally {
    lab.close();
  }
}
