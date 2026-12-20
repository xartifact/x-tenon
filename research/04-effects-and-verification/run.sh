#!/bin/bash
# macOS arm64. See experiments.md for the pinned CLI releases.
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
out=${1:-"$root/observed"}
mkdir -p "$out"
out=$(cd "$out" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export DOTNET_GENERATE_ASPNET_CERTIFICATE=false DOTNET_CLI_TELEMETRY_OPTOUT=1 NO_COLOR=1
export TIMEFORMAT='%3R'
: >"$out/times.tsv"
probe() {
    local name=$1 expected=$2 fragment=$3 code=0
    shift 3
    { time "$@" > "$tmp/log" 2>&1; } 2>"$tmp/time" || code=$?
    printf '%s\t%s\t%s\n' "$name" "$code" "$(cat "$tmp/time")" >>"$out/times.tsv"
    if [[ $expected == ok && $code != 0 || $expected == reject && $code == 0 ]] || { [[ -n $fragment ]] && ! grep -Fq "$fragment" "$tmp/log"; }; then
        echo "Unexpected result: $name rc=$code"; head -30 "$tmp/log"; exit 1
    fi
    sed -e "s!$tmp!TMP!g" -e "s!$root!SRC!g" -e 's!^compile : kklib from: .*!compile : kklib!' "$tmp/log" >"$out/$name.log"
}
cd "$root/koka"
kk=(koka --console=raw --cc=/usr/bin/clang --builddir="$tmp/kk" -v0 -O2 -e)
probe k-window ok True "${kk[@]}" window.kk
[[ $(grep -E '^(True|False)$' "$tmp/log" | paste -sd, -) == True,False,False,True,False ]]
probe k-strict ok False "${kk[@]}" strict.kk
[[ $(grep -c '^False$' "$tmp/log") == 5 ]]
probe k-leak reject 'inferred effect: <size' "${kk[@]}" leak.kk
probe k-noisy reject 'inferred effect: <console' "${kk[@]}" noisy.kk
probe k-alloc ok 'declared as allocating nothing' "${kk[@]}" alloc.kk
grep -E '^(bool kk_window_fixed|  .*kk_window_size_fs__handle\()' "$tmp"/kk/*/*/window.c | head -2 > "$out/k-handler.txt"

cd "$root/roc"
probe r-check ok 'No errors' roc check --no-cache Window.roc
probe r-window ok 'tests passed' roc test --no-cache Window.roc
probe r-strict-check ok 'No errors' roc check --no-cache Strict.roc
probe r-strict reject '2 failed' roc test --no-cache Strict.roc
probe r-leak reject 'pure function is expected' roc check --no-cache Leak.roc
probe r-expect reject 'effectful expect' roc check --no-cache EffectTest.roc

cd "$root/dafny"
df=(dafny verify --cores 1)
probe d-window ok '6 verified, 0 errors' "${df[@]}" --log-format text Window.dfy
probe d-isolated ok '27 verified, 0 errors' "${df[@]}" --isolate-assertions --log-format text Window.dfy
probe d-budget reject '6 out of resource' "${df[@]}" --resource-limit 1 Window.dfy
probe d-frame reject 'modifies clause' "${df[@]}" Frame.dfy
probe d-strict reject 'postcondition' "${df[@]}" Strict.dfy
probe d-blind ok "0 errors" "${df[@]}" BlindSpot.dfy
probe d-overflow reject 'newtype constraint' "${df[@]}" Overflow.dfy
probe d-rollback reject 'postcondition' "${df[@]}" Rollback.dfy
probe d-local ok "2 verified, 0 errors" "${df[@]}" --filter-symbol Cursor.Advance Weak.dfy
probe d-focus ok "2 assertions verified, 0 errors" "${df[@]}" --isolate-assertions --filter-position=:30 --log-format text Window.dfy
probe d-weak reject 'assertion might not hold' "${df[@]}" Weak.dfy
probe d-loop ok '7 verified, 0 errors' "${df[@]}" --verify-included-files Loop.dfy
probe d-invariant reject 'postcondition' "${df[@]}" --verify-included-files NoInvariant.dfy
probe d-translate ok '0 errors' dafny translate cs --cores 1 Window.dfy -o "$tmp/Window.cs"
sed -n '/public static bool Fits(uint/,/^    }/p; /public static void Caller(Cursor/,/^    }/p; /public bool Advance()/,/^    }/p' "$tmp/Window.cs" >"$out/d-methods.txt"
grep -q 'public bool Advance()' "$out/d-methods.txt"

cd "$root/lean"
probe l-auto reject 'omega could not prove' lean AutoOnly.lean
probe l-strict reject 'is false' lean Strict.lean
probe l-overflow ok 'true' lean Overflow.lean
probe l-machine ok 'bv_decide' lean Machine.lean
probe l-plain ok '' lean -c "$tmp/plain.c" Plain.lean
probe l-window ok 'depends on axioms' lean -c "$tmp/window.c" Window.lean
[[ $(grep -E '^(true|false)$' "$tmp/log" | paste -sd, -) == true,false,false,true,false ]]
if grep -Eq 'sorryAx|_native' "$out/l-window.log"; then exit 1; fi
for name in plain window; do
    /usr/bin/clang -O3 -I"$(lean --print-prefix)/include" -S "$tmp/$name.c" -o "$tmp/$name.s"
    sed -n '/^_l_fits:/,/cfi_endproc/p' "$tmp/$name.s" > "$out/$name.s"
    grep -q 'ret' "$out/$name.s"
done
cmp "$out/plain.s" "$out/window.s"
echo "All probes passed. $(wc -l < "$out/times.tsv") commands. Assembly matches."
