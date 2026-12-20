#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
reject() {
  local expected=$1
  shift
  if "$@" >"$tmp/error" 2>&1; then echo "unexpected acceptance" >&2; exit 1; fi
  grep -Ei "$expected" "$tmp/error" | head -1 | sed "s|$tmp/||g"
}
rustc --version
rustc --edition 2021 identity.rs -o "$tmp/identity"
"$tmp/identity"
rustc --edition 2021 model.rs -o "$tmp/rust"
"$tmp/rust"
sed 's|// ADD_CASE|Offline,|' model.rs > "$tmp/new.rs"
reject 'E0004' rustc "$tmp/new.rs" -o "$tmp/invalid"
sed 's/a.clone()/a/' model.rs > "$tmp/moved.rs"
reject 'E0382' rustc "$tmp/moved.rs" -o "$tmp/invalid"
swiftc --version
swiftc model.swift -o "$tmp/swift"
"$tmp/swift"
sed 's|// ADD_CASE|case offline|' model.swift > "$tmp/new.swift"
reject 'switch must be exhaustive' swiftc -typecheck "$tmp/new.swift"
if command -v kotlinc >/dev/null; then
  kotlin_compile(){ kotlinc "$@" -include-runtime -d "$tmp/model.jar"; }
  runtime="$tmp/model.jar"
else
  cp ../../../research/02-modern-languages/kotlin/{build.gradle,settings.gradle} "$tmp"
  gradle_bin=${GRADLE:-$(command -v gradle || true)}
  if [[ -z "$gradle_bin" ]]; then
    candidates=("$HOME"/.gradle/wrapper/dists/gradle-9.8.2-bin/*/gradle-*/bin/gradle)
    gradle_bin=${candidates[0]}
  fi
  "$gradle_bin" -p "$tmp" --offline -q paths
  compiler=$(cat "$tmp/compiler.cp")
  std=$(tr ':' '\n' < "$tmp/analysis.cp" | grep '/kotlin-stdlib-2.5.0.jar$')
  kotlin_compile(){ java -cp "$compiler" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-reflect -no-stdlib -classpath "$std" "$@" -d "$tmp/model.jar"; }
  runtime="$tmp/model.jar:$std"
fi
kotlin_compile -version Model.kt
java -cp "$runtime" ModelKt
sed 's|// ADD_CASE|data object Offline: Issue { override val line = 0 }|' Model.kt > "$tmp/New.kt"
reject 'exhaustive' kotlin_compile "$tmp/New.kt"

rustc --edition 2021 methods.rs -o "$tmp/methods"
"$tmp/methods"
sed 's|// AFTER_MOVE|b.size();|' methods.rs > "$tmp/consumed.rs"
reject 'E0382' rustc --edition 2021 "$tmp/consumed.rs" -o "$tmp/invalid"
swiftc methods.swift -o "$tmp/methods-swift"
"$tmp/methods-swift"
sed 's/^var b =/let b =/' methods.swift > "$tmp/immutable.swift"
reject 'cannot use mutating member' swiftc -typecheck "$tmp/immutable.swift"
kotlin_compile Methods.kt
java -cp "$runtime" MethodsKt
