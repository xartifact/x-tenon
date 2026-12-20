#!/bin/bash
# Optional selector: rust, hylo or pony. Vale runs separately.
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HYLO_DEFAULT_CACHE_ROOT="$tmp/cache"
probe() {
  local name=$1 expect=$2 rc=0
  shift 2
  echo "=== $name ==="
  "$@" >"$tmp/log" 2>&1 || rc=$?
  if [[ $expect == ok ]]; then
    if ((rc)); then cat "$tmp/log"; exit 1; fi
    echo accepted
  else
    sed -e "s|$root/||g" -e "s|$tmp/|TMP/|g" -e '/^Building /d' "$tmp/log" | head -32
    ((rc != 0)) && grep -Fq "$expect" "$tmp/log" || exit 1
  fi
}
if [[ ${1:-rust} == rust ]]; then
  rustc -V
  for spec in ok:ok source:ok callback_escape:lifetime blocked:E0506 alias:E0499 index:E0499 stale:E0502 moved:E0382 escape:E0515 choose:E0106 shared:E0277 spawn:E0373 dropped:E0505; do
    f=${spec%:*}
    probe "$f" "${spec#*:}" rustc --edition=2024 "rust/$f.rs" -o "$tmp/test"
    if [[ $f == ok || $f == source ]]; then "$tmp/test"; fi
  done
fi
if [[ ${1:-hylo} == hylo ]]; then
  "${HC:?set HC to the absolute path to Hylo hc}" --version
  for f in live disjoint yield choose blocked stale alias moved; do
    expect=ok
    case $f in
      blocked|stale|alias) expect="illegal 'inout' access";;
      moved) expect="use of consumed object";;
    esac
    probe "$f" "$expect" "$HC" "hylo/$f.hylo" -o "$tmp/test"
    if [[ $expect == ok ]]; then "$tmp/test"; echo 'run=0'; fi
  done
fi
if [[ ${1:-pony} == pony ]]; then
  "${PONYC:?set PONYC to ponyc}" --version
  for f in local send immutable moved alias shared; do
    case $f in
      moved) expect="can't use a consumed";;
      alias) expect="is not a subtype";;
      shared) expect="this parameter must be sendable";;
      *) expect=ok;;
    esac
    probe "$f" "$expect" "$PONYC" -o "$tmp" "pony/$f"
    if [[ $expect == ok ]]; then
      output=$("$tmp/$f" --ponymaxthreads=2)
      echo "$output"
      if [[ $f == immutable ]]; then [[ $output == $'42\n42' ]]; else [[ $output == 43 ]]; fi
    fi
  done
fi
