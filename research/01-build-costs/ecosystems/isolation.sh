#!/bin/bash
set -euo pipefail
: "${D:?}"
export GOCACHE="$D/gocache" GOMODCACHE="$D/mod" GOPROXY=off GOTOOLCHAIN=local
for i in 1 2 3 4; do
 tree="$HOME/.codex/worktrees/$(basename "$D")-$i/packages"
 cd "$tree"
 [[ ! -e pom.xml && ! -e go.work && ! -e sibling ]]
 cat >pom.xml <<'POM'
<project xmlns="http://maven.apache.org/POM/4.0.0">
<modelVersion>4.0.0</modelVersion><groupId>lab</groupId><artifactId>root</artifactId>
<version>1.0-SNAPSHOT</version><packaging>pom</packaging>
<modules><module>lib</module><module>consumer</module></modules>
</project>
POM
 n=$((30+i))
 sed -i '' "s/VALUE = 10/VALUE = $n/" lib/src/main/java/lab/Tag.java
 mkdir sibling
 echo 'module example.org/sibling' > sibling/go.mod
 echo "package sibling;func Value()int{return $n}" > sibling/sibling.go
 printf 'go 1.26.0\nuse (\n ./go\n ./sibling\n)\n' >go.work
 cat >go/main.go <<'GO'
package main
import ("fmt";"example.org/sibling")
func main(){fmt.Println(sibling.Value())}
GO
done
for i in 1 2 3 4; do
 (
 cd "$HOME/.codex/worktrees/$(basename "$D")-$i/packages"
 mvn -B -o -Dmaven.repo.local="$D/m2" -pl consumer -am compile >"$D/reactor$i"
 java -cp consumer/target/classes lab.Read >"$D/java$i"
 cd go
 GOWORK="$PWD/../go.work" go build -trimpath -o app .
 ./app >"$D/go$i"
 ) &
done
wait
for i in 1 2 3 4; do
 j=$(cat "$D/java$i"); g=$(cat "$D/go$i"); n=$((30+i))
 echo "tree=$i expected=$n reactor=$j go.work=$g"
 [[ "$j" == "$n" && "$g" == "$n" ]]
done
