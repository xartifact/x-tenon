#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cargo build --offline --locked --lib --message-format=json > "$d/build.jsonl"
paths=()
while IFS= read -r path; do
  paths+=("-L" "dependency=$path")
done < <(bun -e 'import {dirname} from "node:path";
const dirs=new Set();
for(const line of (await Bun.stdin.text()).trim().split("\n")){
 const r=JSON.parse(line);
 if(r.reason==="compiler-artifact")for(const file of r.filenames) dirs.add(dirname(file));
}
for(const dir of dirs) console.log(dir)' < "$d/build.jsonl")
args=()
if [[ "$#" == 2 && "$1" == --test-only ]];then
  args+=("$2")
fi
cargo run --offline --locked --example name_ir -- ${args[@]+"${args[@]}"} > "$d/names.ll"
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
clang -O2 -Wno-override-module -c "$d/names.ll" -o "$d/names.o"
rustc --edition 2024 -O -D warnings -C overflow-checks=yes "${paths[@]}" --extern tenon="$target/debug/libtenon.rlib" -C link-arg="$d/names.o" bootstrap/names/bench.rs -o "$d/bench"
bun -e 'const r=Bun.spawnSync(process.argv.slice(1),{timeout:60000,stderr:"inherit",stdout:"inherit"});process.exit(r.exitCode??1)' "$d/bench" "$@"
