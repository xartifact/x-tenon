export const ids = [
  "tenon",
  "tenonO2",
  "go",
  "rustc",
  "cargo",
  "zig",
  "c",
  "cpp",
];
export function sample(round: number) {
  let x = (round + 17) * 7919;
  let b = 0;
  const bytes = Buffer.alloc(16384);
  for (let i = 0; i < bytes.length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    const bit = x & 1;
    b += bit;
    bytes[i] = 97 + bit;
  }
  return { data: bytes.toString(), exit: (b * 512) % 251 };
}
