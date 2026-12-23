#!/bin/bash
# Run from compiler/. Only the generated C, driver and Tenon sources enter the container.
set -euo pipefail
image=${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}
if [[ $# != 2 ]];then echo 'usage: run.sh compiler.c NEW_DIRECTORY' >&2;exit 2;fi
mkdir "$2"
out=$(cd "$2" && pwd)
d=$(mktemp -d)
id=
cleanup(){
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
mkdir -p "$d/bootstrap/emit" "$d/bootstrap/product"
mkdir "$d/examples"
cp examples/main.ten "$d/examples/"
mkdir "$d/session"
cp bootstrap/product/session/{client,constraints,intent_binding,grounding,clarification,preview,approval,migration,inquiry,decisions}.py "$d/session/"
cp bootstrap/product/{tenon-explore,tenon-contract} "$d/"
cp "$1" "$d/compiler.c"
cp ../LICENSE bootstrap/product/README.md bootstrap/product/linux/{inside.sh,portable.sha256} "$d"
cp bootstrap/emit/{selfhost.sh,trace.h} "$d/bootstrap/emit/"
cp bootstrap/product/{driver.c,resident.c,encode.c,worker.c,worker.sh,invoke.c,Policy.pm,delta.pl,increment.h,project.h,cache.h,repair.h,semantic.h,proof.h,reuse.h,facts.ten,certify.ten,transform.ten,query.ten,evidence.ten,decision.ten,contract.ten,compact.ten,audit.ten,impact.ten,checked.ten,frames.ten,plan.ten,verify.sh,build.sh} "$d/bootstrap/product/"
for src in bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten;do
  mkdir -p "$d/${src%/*}"
  cp "$src" "$d/$src"
done
id=$(docker create --network none --platform linux/amd64 "$image" /bin/bash inside.sh)
docker cp "$d/." "$id:/work"
docker start -a "$id" 2>&1 | tee "$out/report.txt"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
docker cp "$id:/work/delivery" "$out/tenon-cli"
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$out/tenon-0.2.0-cli-linux-x86_64.tar.gz" -C "$out" tenon-cli
