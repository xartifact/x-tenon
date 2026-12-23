import { resolve } from "node:path";
import assert from "node:assert/strict";

// Decode only the test output. Token recognition and location calculation are native.
export function inspect(
  exe: string,
  path: string,
  available: string,
  methods?: string,
) {
  const result = Bun.spawnSync(
    [exe, path, available, ...(methods === undefined ? [] : [methods])],
    {
      env: { PATH: "" },
      timeout: 2500,
      maxBuffer: 1024 * 1024,
    },
  );
  const { stdout, exitCode } = result;
  const diagnostic = result.stderr.toString();
  if (exitCode !== 0 && exitCode !== 1) return { exitCode, diagnostic };
  let offset = 0,
    end = 0,
    line = 1,
    column = 1;
  function number() {
    let n = 0;
    while (offset < stdout.length) {
      const b = stdout[offset++];
      n += b;
      if (b !== 255) return n;
    }
    throw Error("incomplete field");
  }
  const records = [];
  while (offset < stdout.length) {
    const start = end + number();
    const length = number();
    end = start + length;
    const lines = number();
    line += lines;
    column = (lines ? 1 : column) + number();
    assert(offset + length <= stdout.length);
    const text = stdout.subarray(offset, offset + length).toString();
    offset += length;
    records.push({ text, start, end, line, column });
  }
  if (exitCode === 1) {
    assert.equal(records.length, 1);
    return { exitCode, diagnostic, at: records[0] };
  }
  assert.equal(diagnostic, "");
  const cursor = records.pop();
  assert(cursor && cursor.text === "" && records.length > 0);
  const start = records.findIndex((r) => r.text === "use");
  const imports = records.slice(1, start < 0 ? records.length : start);
  const extensions = [];
  if (start >= 0)
    for (let i = start; i < records.length; i += 3) {
      assert.equal(records[i].text, "use");
      assert(records[i + 2]);
      extensions.push({ owner: records[i + 1], member: records[i + 2] });
    }
  return {
    exitCode,
    module: records[0],
    imports,
    ...(methods === undefined ? {} : { extensions }),
    cursor,
  };
}
if (import.meta.main) {
  const result = inspect(
    resolve(Bun.argv[2]),
    resolve(Bun.argv[3]),
    Bun.argv[4] ?? "",
    Bun.argv[5],
  );
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.exitCode ?? 1;
}
