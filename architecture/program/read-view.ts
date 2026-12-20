import { readModule } from "./parse";
import { compile } from "./check";
import { reviewFailures } from "./review";

// Produce a read-only review projection. Never edit or grant access on a failed check.
function project(files: Record<string, string>, compact: boolean) {
  const r = compile(files);
  if (!r.accepted) return r;
  const imports = new Map<string, Set<string>>();
  const offsets = new Map<string, Set<number>>();
  for (const { file, bindings } of r.reports)
    for (const b of bindings) {
      if (b.implicit === compact || b.mode !== "read") continue;
      if (compact) {
        if (!imports.has(file)) imports.set(file, new Set(readModule(files[file]).imports.keys()));
        if (imports.get(file)!.has(b.receiver)) continue;
      }
      if (!offsets.has(file)) offsets.set(file, new Set());
      offsets.get(file)!.add(b.at);
    }
  const projected = { ...files };
  for (const [file, sites] of offsets) {
    let src = files[file];
    for (const pos of [...sites].sort((a, b) => b - a))
      src =
        src.slice(0, pos) +
        (compact ? src.slice(pos).replace(/^read[ \t]+(?=[a-z])/, "") : "read " + src.slice(pos));
    projected[file] = src;
  }
  const strict = compile(projected, compact ? "default-read" : "explicit");
  if (!strict.accepted) return strict;
  const diff = reviewFailures(files, projected);
  if (!diff.valid || diff.changes?.length) throw Error("review view changed bindings");
  return { accepted: true as const, files: projected };
}
export const expandReads = (files: Record<string, string>) => project(files, false);
export const compactReads = (files: Record<string, string>) => project(files, true);
if (import.meta.main) {
  const paths = Bun.argv.slice(2);
  const compact = paths[0] === "--compact";
  if (compact) paths.shift();
  if (!paths.length) throw Error("supply entry file and imports");
  const files: Record<string, string> = Object.create(null);
  for (const p of paths) files[p] = await Bun.file(p).text();
  const view = project(files, compact);
  if (view.accepted) process.stdout.write(view.files[paths[0]]);
  else {
    console.error(JSON.stringify(view.error));
    process.exitCode = 1;
  }
}
