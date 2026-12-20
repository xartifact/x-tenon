#!/bin/bash
# Run on Apple Silicon with Rosetta, JDK and Apple clang.
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
v=${VALE_HOME:?point to extracted Vale Mac directory}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat "$v/valec-version.txt"
grep 'Default is' "$v/valec-help-build.txt"
export CCC_OVERRIDE_OPTIONS='+-arch +x86_64'
for f in live stale moved escape; do
  for m in default resilient-v3 assist; do
    t="$tmp/$f-$m"
    flags=()
    if [[ $m != default ]]; then flags=(--region_override "$m"); fi
    echo "=== $f $m ==="
    if ! "$v/valec" build ${flags[@]+"${flags[@]}"} --llvm_ir true --output_dir "$t" "demo=$root/$f.vale" > "$tmp/build" 2>&1; then
      if [[ $f == moved ]] && grep -F "Can't use local that was already moved" "$tmp/build"; then continue; fi
      tail -16 "$tmp/build"; exit 1
    fi
    [[ $f != moved ]]
    grep 'Region override:' "$tmp/build"
    if [[ $f == stale && $m != assist ]]; then
      grep 'isLive = icmp eq' "$t/build.ll" | head -3
    fi
    code=0
    "$t/main" > "$tmp/out" 2> "$tmp/err" || code=$?
    echo "exit=$code"
    cat "$tmp/out"
    if [[ -s "$tmp/err" ]]; then sed -E $'s/\033\\[[0-9;]*m//g' "$tmp/err"; echo; fi
    if [[ $f == live ]]; then
      [[ $code == 0 && $(cat "$tmp/out") == 43 ]]
    elif [[ $m == assist ]]; then
      [[ $code == 1 && $(cat "$tmp/out") != *after* ]]
      grep -qi dangling "$tmp/err"
    else
      [[ $code == 14 && $(cat "$tmp/out") == *after* ]]
      grep -qi dangling "$tmp/err"
    fi
  done
done
