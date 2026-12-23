#!/bin/bash
set -euo pipefail
test ! -e "$2"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
root="$work/tenon-cli"
mkdir -p "$root/bootstrap/product" "$root/bootstrap/emit"
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
for src in "${files[@]}";do mkdir -p "$root/${src%/*}";cp "$src" "$root/$src";done
mkdir "$root/examples"
cp examples/main.ten "$root/examples/"
mkdir "$root/session"
cp bootstrap/product/session/{client,constraints,intent_binding,grounding,clarification,preview,approval,migration,inquiry,decisions}.py "$root/session/"
cp bootstrap/product/{tenon-explore,tenon-contract} "$root/"
cp "$1" "$root/compiler.c"
cp ../LICENSE bootstrap/product/README.md "$root/"
cp bootstrap/product/{driver.c,resident.c,encode.c,worker.c,worker.sh,invoke.c,Policy.pm,delta.pl,increment.h,project.h,cache.h,repair.h,semantic.h,proof.h,reuse.h,facts.ten,certify.ten,transform.ten,query.ten,evidence.ten,decision.ten,contract.ten,compact.ten,audit.ten,impact.ten,checked.ten,frames.ten,plan.ten,verify.sh,build.sh} "$root/bootstrap/product/"
cp bootstrap/emit/{selfhost.sh,trace.h} "$root/bootstrap/emit/"
(
cd "$root"
bash bootstrap/product/build.sh compiler.c tenon
env -i PATH='' ./tenon emit "${files[@]}" --entry emit.start -o regenerated.c
cmp compiler.c regenerated.c
rm regenerated.c
./tenon build bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/decision.ten --entry decision.start -o decision
./tenon build bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/contract.ten --entry contract.start -o contract
./tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten bootstrap/product/audit.ten --entry audit.start -o audit
./tenon build bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/compact.ten --entry compact.start -o compact
./tenon emit bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/compact.ten --entry compact.start -o compact.c
/usr/bin/clang -std=c11 -O1 -I. -c bootstrap/product/encode.c -o encode.o
rm compact.c
./tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten bootstrap/product/evidence.ten bootstrap/product/impact.ten --entry impact.start -o impact
shared_src=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten)
./tenon build "${shared_src[@]}" bootstrap/{scalars/scalars,emit/emit}.ten --entry emit.start -o frontend
./tenon build "${shared_src[@]}" bootstrap/product/{audit,evidence,impact,checked}.ten --entry checked.start -o checked
./tenon build bootstrap/{lexer,header/header,names/names,tree/tree}.ten bootstrap/product/{evidence,plan}.ten --entry plan.start -o plan
./tenon build bootstrap/{lexer,header/header,names/names,tree/tree}.ten bootstrap/product/frames.ten --entry frames.start -o frames
bash bootstrap/product/worker.sh .
shasum -a 256 examples/main.ten frames kernel frontend checked plan impact encode.o README.md LICENSE tenon tenon-explore tenon-contract decision contract audit compact compiler.c session/*.py bootstrap/emit/{selfhost.sh,trace.h} bootstrap/product/* "${files[@]}" >SHA256SUMS
)
COPYFILE_DISABLE=1 tar -czf "$2" -C "$work" tenon-cli
