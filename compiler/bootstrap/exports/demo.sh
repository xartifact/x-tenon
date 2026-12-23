#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
cargo build --offline --locked
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
cli="$target/debug/tenon"
sources=(bootstrap/lexer.ten bootstrap/header/header.ten)
"$cli" build "${sources[@]}" bootstrap/exports/exports.ten --entry exports.start --profile release -o "$out/exports" >&2
"$cli" build "${sources[@]}" --entry header.activate --profile release -o "$out/activate" >&2
methods=""
for dependency in methods/{model,inc,peek}.ten; do
  part=$("$out/exports" "$dependency")
  methods+="$part"
done
bun bootstrap/header/inspect.ts "$out/activate" methods/client.ten "model inc peek" "$methods"
