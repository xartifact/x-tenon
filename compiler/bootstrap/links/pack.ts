import { readFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
export function bundle(sources: Buffer[]) {
  let offset = 0;
  const frames = new Map<number, string>();
  const bytes = Buffer.concat(
    sources.flatMap((src) => {
      const size = Buffer.alloc(4);
      size.writeUInt32LE(src.length);
      frames.set(
        offset + 4,
        "sha256:" + createHash("sha256").update(src).digest("hex"),
      );
      offset += 4 + src.length;
      return [size, src];
    }),
  );
  return { bytes, frames };
}
if (import.meta.main) {
  const types = Bun.argv[3] === "--types";
  const { bytes, frames } = bundle(
    Bun.argv.slice(types ? 4 : 3).map((path) => readFileSync(path)),
  );
  const dir = mkdtempSync(join(tmpdir(), "tenon-links-"));
  try {
    const file = dir + "/pack";
    await Bun.write(file, bytes);
    const result = Bun.spawnSync([Bun.argv[2], file]);
    if (result.stderr.length) process.stderr.write(result.stderr);
    const out = result.stdout;
    if (out.length % 17 !== 0) throw Error("truncated record");
    const rows = [];
    function source(base: number) {
      const snapshot = frames.get(base);
      if (!snapshot) throw Error("invalid frame");
      return snapshot;
    }
    for (let i = 0; i < out.length; i += 17) {
      const owner = out.readUInt32LE(i + 9);
      if (types && out[i] === 0) {
        const tag = out.readUInt32LE(i + 13);
        const type = [
          "",
          "U64",
          "Bool",
          "Unit",
          "Bytes",
          "View",
          "ReadBytes",
          "EditBytes",
        ][tag];
        if (!type || owner !== 0) throw Error("invalid type record");
        rows.push({
          code: 0,
          source: source(out.readUInt32LE(i + 1)),
          at: out.readUInt32LE(i + 5),
          type,
        });
        continue;
      }
      if (types) {
        rows.push({
          code: out[i],
          source: source(out.readUInt32LE(i + 1)),
          at: out.readUInt32LE(i + 5),
          related: owner
            ? { source: source(owner), at: out.readUInt32LE(i + 13) }
            : null,
        });
        continue;
      }
      rows.push({
        code: out[i],
        source: source(out.readUInt32LE(i + 1)),
        at: out.readUInt32LE(i + 5),
        target: owner ? source(owner) : null,
        declaration: owner ? out.readUInt32LE(i + 13) : null,
      });
    }
    if (result.exitCode === 0)
      rows.sort((a, b) => a.source.localeCompare(b.source) || a.at - b.at);
    for (const row of rows) console.log(JSON.stringify(row));
    process.exitCode = result.exitCode ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
