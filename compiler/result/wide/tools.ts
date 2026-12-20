import { join } from "node:path";
export const ids = ["tenon", "go", "rustc", "cargo", "zig", "c", "cpp"] as const;
export const additions = [
  {
    id: "zig",
    file: "demo.zig",
    command: [process.env.ZIG || "zig", "build-exe", "demo.zig", "-O", "Debug"],
  },
  { id: "c", file: "demo.c", command: ["clang", "-std=c17", "demo.c"] },
  { id: "cpp", file: "demo.cpp", command: ["clang++", "-std=c++23", "demo.cpp"] },
];
export function build(tool: (typeof additions)[number], exe: string) {
  return [...tool.command, ...(tool.id === "zig" ? ["-femit-bin=" + exe] : ["-o", exe])];
}
export function caches(cwd: string) {
  return {
    ZIG_GLOBAL_CACHE_DIR: join(cwd, "zig-global"),
    ZIG_LOCAL_CACHE_DIR: join(cwd, "zig-local"),
    CLANG_MODULE_CACHE_PATH: join(cwd, "clang-modules"),
  };
}
