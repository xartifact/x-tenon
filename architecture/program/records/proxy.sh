#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
rustc --version
for cfg in separate shared; do
  for order in project delayed; do
    echo "$cfg $order"
    if rustc -O --edition 2024 --cfg "$cfg" --cfg "$order" proxy.rs -o "$tmp/check" 2>"$tmp/error"; then
      "$tmp/check"
      test "$cfg $order" = "separate project"
    else
      grep -F 'error[E0505]' "$tmp/error"
      test "$cfg $order" != "separate project"
    fi
  done
done
