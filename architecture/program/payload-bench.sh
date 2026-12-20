#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -f "$tmp/probe" "$tmp/counts" "$tmp/times"; rmdir "$tmp"' EXIT
rustc -vV >&2
if [[ "$(uname -s)" == Darwin ]]; then sysctl -n machdep.cpu.brand_string >&2; fi
flags=(--edition=2021 -C opt-level=3 -C panic=abort)
rustc "${flags[@]}" --cfg meter payload-probe.rs -o "$tmp/probe"
"$tmp/probe" > "$tmp/counts"
rustc "${flags[@]}" payload-probe.rs -o "$tmp/probe"
"$tmp/probe" > "$tmp/times"
# Keep allocation counts from the metered build and times from the ordinary build.
paste -d, "$tmp/counts" "$tmp/times" | awk -F, 'BEGIN{OFS=","}
NF!=18 || $1!=$10 || $2!=$11 || $3!=$12 || $4!=$13 {exit 1}
{print $1,$2,$3,$4,$5,$6,$16,$17,$18}'
