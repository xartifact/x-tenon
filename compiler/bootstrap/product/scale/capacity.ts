import { Lab, graph } from "./graphs";
import { hash } from "../behavior/probes";
import { join } from "node:path";
import { writeFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const lab = new Lab();
try {
  const path = join(lab.cache, "facts-v1.pack");
  const g = graph(15, true);
  lab.put(g.src);
  // Force the real record to be the oldest of 1024 different slots.
  lab.preview(g.position(0), "packed");
  const real = readFileSync(path, "ascii").slice(64);
  const pad = Array.from(
    { length: 1023 },
    (_, i) => hash(String(i)) + hash("fake" + i),
  ).join("");
  const body = pad + real;
  writeFileSync(path, hash(body) + body);
  const first = lab.preview(g.position(0), "packed");
  assert.equal(first.reuse.functions, 15);
  assert.equal(readFileSync(path, "ascii"), hash(body) + body);
  assert.equal(lab.preview(g.position(1), "packed").reuse.functions, 0);
  const full = readFileSync(path, "ascii");
  assert.equal(full.length, 131136);
  assert.equal(full.slice(0, 64), hash(full.slice(64)));
  assert.equal(full.slice(192), pad);
  assert.equal(lab.preview(g.position(0), "packed").reuse.functions, 0);
  assert.deepEqual(lab.preview(g.position(0), "packed").plan, first.plan);
  writeFileSync(path, full + "!");
  assert.equal(lab.preview(g.position(0), "packed").reuse.functions, 0);
  assert.equal(readFileSync(path).length, 192);
  console.log(
    "1024-slot fixture: read order stable, oldest write evicted, malformed size rebuilt",
  );
} finally {
  lab.close();
}
