#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
rustc --version
rustc --edition 2024 -O proxy.rs -o "$tmp/test"
"$tmp/test"
for cfg in escape late; do
  if rustc --edition 2024 -O --cfg "$cfg" proxy.rs -o "$tmp/test" 2>"$tmp/errors"; then
    echo "unexpected success for $cfg" >&2
    exit 1
  fi
  case "$cfg" in
    escape) grep -F 'error[E0515]' "$tmp/errors" ;;
    late) grep -F 'error[E0505]' "$tmp/errors" ;;
  esac
done
