import { Lab, original, files, hash } from "../behavior/probes";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { query } from "./dev";
export type Edit = [string, number, string];
// Independent hand-audited coordinates and swaps, never shown to the model.
const swaps: [number, number, string, string][][] = [
  [
    [4, 7, "kind: U64", "arity: U64"],
    [4, 22, "kind", "arity"],
    [4, 123, "9", "0"],
    [4, 140, "2", "0"],
    [4, 156, "1", "0"],
    [4, 200, "kind", "count"],
    [6, 9, "kind", "0"],
  ],
  [
    [4, 65, "begin: U64", "atomOnly: Bool"],
    [4, 237, "5", "false"],
    [6, 26, "nextNode", "false"],
    [6, 30, "value", "true"],
    [6, 138, "cursor", "tag == 17"],
  ],
];
export const golden = swaps.map((group) =>
  group.map(([f, line, a, b]): Edit => {
    const before = original[f].split("\n")[line - 1];
    const after = before.replace(a + ", " + b, b + ", " + a);
    assert.notEqual(before, after);
    return [files[f], line, after];
  }),
);
export function parse(text: string | null): Edit[] | null {
  let data;
  try {
    data = JSON.parse(
      text?.trim().replace(/^`{3}(?:json)?\s*\n([\s\S]*?)\n`{3}$/i, "$1") ?? "",
    );
  } catch {
    return null;
  }
  if (!Array.isArray(data) || data.length > 16) return null;
  const seen = new Set();
  for (const e of data) {
    if (!Array.isArray(e) || e.length !== 3) return null;
    const [file, n, s] = e,
      idx = files.indexOf(file),
      id = file + ":" + n;
    if (
      ![4, 6].includes(idx) ||
      !Number.isInteger(n) ||
      n < 1 ||
      n >= original[idx].split("\n").length ||
      typeof s !== "string" ||
      s.length > 512 ||
      /[\r\n\0]/.test(s) ||
      seen.has(id)
    )
      return null;
    seen.add(id);
  }
  return data;
}
export function apply(edits: Edit[]) {
  const src = original.slice();
  for (const [file, n, s] of edits) {
    const idx = files.indexOf(file),
      lines = src[idx].split("\n");
    lines[n - 1] = lines[n - 1].match(/^ */)![0] + s.trim();
    src[idx] = lines.join("\n");
  }
  return src;
}
export const exact = (t: number, src: string[]) =>
  src.every((s, i) => s === apply(golden[t])[i]);
export function pack(src: string[]) {
  return Buffer.concat([
    Buffer.from("TNP1"),
    ...src.flatMap((s) => {
      const b = Buffer.from(s),
        size = Buffer.alloc(4);
      size.writeUInt32LE(b.length);
      return [size, b];
    }),
  ]);
}
export function probe(l: Lab, src: string[], reference: string) {
  l.put(src);
  const build = l.compile("build", "-o", "compiler");
  assert.equal(build.exitCode, 0);
  writeFileSync(join(l.dir, "base.pack"), pack(original));
  const result = l.run(join(l.dir, "compiler"), "base.pack", "emit");
  return {
    code: result.exitCode,
    same: result.exitCode === 0 && hash(result.stdout) === reference,
  };
}
if (import.meta.main) {
  const l = new Lab();
  try {
    l.put(original);
    const reference = l.emit()!;
    assert.ok(reference);
    for (const t of [0, 1]) {
      const { sites } = query(l, t);
      assert.deepEqual(
        sites.map((s) => [s.file, s.line]),
        golden[t].map(([file, n]) => [file, n]),
      );
      assert.deepEqual(probe(l, apply(golden[t]), reference), {
        code: 0,
        same: true,
      });
      const missed = apply(golden[t].slice(0, -1));
      l.put(missed);
      const check = l.compile("check");
      if (t === 0) {
        assert.equal(check.exitCode, 0);
        assert.equal(probe(l, missed, reference).same, false);
      } else assert.notEqual(check.exitCode, 0);
      console.log(
        t,
        sites.length,
        "sites, migrated compiler reproduced original C, omitted caller check",
        check.exitCode,
      );
    }
  } finally {
    l.close();
  }
}
