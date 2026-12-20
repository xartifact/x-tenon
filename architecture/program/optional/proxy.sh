#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
rustc --version
rustc -O --edition 2024 proxy.rs -o "$tmp/proxy"
"$tmp/proxy"
