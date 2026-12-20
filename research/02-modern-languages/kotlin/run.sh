#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
"${GRADLE:-gradle}" -q paths
A=$(cat analysis.cp)
C=$(cat compiler.cp)
std=$(tr ':' '\n' < analysis.cp | grep '/kotlin-stdlib-2.5.0.jar$')
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
kc() { java -cp "$C" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-reflect -no-stdlib "$@"; }
java -version
kc -version
kc -classpath "$A" Probe.kt -d "$tmp/probe.jar"
cp Test.kt "$tmp"
cd "$tmp"
mkdir api app
for stage in base apiOnly changed bad fixed; do
    echo "=== $stage ==="
    result='User?'; missing='null'
    direct='api.findUser(id)?.name'; forward='User?'
    access='val snapshot = current; return if (snapshot != null) snapshot.name else null'
    case $stage in
        base) result=User; missing='error("missing")' ;;
        bad) direct='api.findUser(id)?.name ?: ""' ;;
    esac
    if [[ $stage == base || $stage == apiOnly || $stage == changed ]]; then
        direct='api.findUser(id).name'; forward=User
        access='return if (current != null) current.name else null'
    fi
    cat >api/Users.kt <<SRC
package api
class User(val name: String)
fun findUser(id: Int): $result = when (id) { 1 -> User("Ada"); 2 -> User(""); else -> $missing }
SRC
    probe=""
    boxType=$result
    if [[ $stage == base || $stage == apiOnly ]]; then
        boxType=User
        access="return current.name"
    else
        probe="class Changing { private var reads = 0; val current: User? get() = if (++reads == 1) User(\"Ada\") else null; fun read(): String? { $access } }"
    fi
    cat >app/Client.kt <<SRC
package app
import api.User
fun direct(id: Int): String? = $direct
fun guarded(id: Int): String? {
    val local: User? = api.findUser(id)
    return if (local != null) local.name else null
}
fun forward(id: Int): $forward = api.findUser(id)
object Other { fun findUser(id: Int) = "other" }
fun unrelated() = Other.findUser(0)
class Box(var current: $boxType) {
    fun read(): String? { $access }
}
$probe
SRC
    if [[ $stage == fixed || $stage == bad ]]; then
        echo 'fun checkChanging() { check(app.Changing().read() == "Ada"); println("changing=Ada") }' > Changing.kt
    else
        echo "fun checkChanging() {}" > Changing.kt
    fi
    java -cp "probe.jar:$A" ProbeKt "$PWD" "$std" | tee probe.log
    [[ $(grep -c " api/findUser " probe.log) == 3 ]]
    grep -q "app/Other.findUser" probe.log
    if [[ $stage == changed || $stage == apiOnly ]]; then
        grep -q "UNSAFE_CALL" probe.log
        grep -q "RETURN_TYPE_MISMATCH" probe.log
        if [[ $stage == changed ]]; then [[ $(grep -c SMARTCAST_IMPOSSIBLE probe.log) == 2 ]]; fi
    else
        ! grep -q "^ERROR" probe.log || exit 1
    fi
    kc -classpath "$std" api/Users.kt -d api.jar
    tests=(Test.kt Changing.kt)
    if [[ $stage == apiOnly ]]; then tests=(); fi
    if kc -Xrender-internal-diagnostic-names -classpath "api.jar:$std" app/Client.kt "${tests[@]}" -d app.jar; then
        [[ $stage != changed && $stage != apiOnly ]]
        java -cp "app.jar:api.jar:$std" TestKt "$stage"
    else
        [[ $stage == changed || $stage == apiOnly ]]
    fi
done
