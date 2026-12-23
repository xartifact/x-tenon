// Only use information available after the preceding response, never the oracle.
export function nextSize(
  width: number,
  valid: boolean,
  ms: number,
  output: number,
) {
  if (!valid || ms >= 30000 || output >= 3000)
    return Math.max(1, Math.floor(width / 2));
  if (ms <= 12000 && output <= 1200) return Math.min(4, width * 2);
  return width;
}
