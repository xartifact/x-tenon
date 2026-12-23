#!/bin/bash
set -euo pipefail
export LC_ALL=C
test "$(uname -m)" = x86_64
test "$(dpkg --print-architecture)" = amd64
uname -sm
cat /etc/debian_version
dpkg-query -W clang clang-14 binutils libc6-dev libdigest-sha-perl
for tool in rustc cargo bun;do
  if command -v "$tool";then echo "unexpected tool $tool" >&2; exit 1;fi
done
echo 'no rustc, cargo or bun'
env -i PATH='' /usr/bin/clang -std=c11 -O1 compiler.c -o first-linux
bash bootstrap/emit/selfhost.sh --from ./first-linux chain
cmp compiler.c chain/third/compiler.c
(cd chain/third && sha256sum -c ../../portable.sha256)
wc -c chain/third/{compiler.c,tenon}
for file in chain/{second,third}/tenon; do
  readelf -h "$file" | grep -E 'Class:|Machine:'
  readelf -h "$file" | grep -q 'Advanced Micro Devices X86-64'
done
for g in second third;do
  bash bootstrap/product/build.sh "chain/$g/compiler.c" "chain/$g/cli"
done
cmp chain/second/cli chain/third/cli
sha256sum chain/{second,third}/cli
bash bootstrap/product/verify.sh chain/third/compiler.c
bash bootstrap/emit/selfhost.sh --from ./chain/third/cli repeat
cmp repeat/third/tenon chain/third/tenon
for name in compiler.c events facts status tokens;do
  cmp "repeat/third/$name" "chain/third/$name"
done
mkdir delivery
cp -R bootstrap session examples delivery/
cp tenon-explore tenon-contract LICENSE README.md chain/third/compiler.c delivery/
cp chain/third/cli delivery/tenon
(
 cd delivery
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
shasum -a 256 examples/main.ten frames kernel frontend checked plan impact encode.o README.md LICENSE tenon tenon-explore tenon-contract decision contract audit compact compiler.c session/*.py bootstrap/emit/{selfhost.sh,trace.h} bootstrap/product/{build.sh,verify.sh,driver.c,resident.c,encode.c,worker.c,worker.sh,invoke.c,Policy.pm,delta.pl,increment.h,project.h,cache.h,repair.h,semantic.h,proof.h,reuse.h} bootstrap/lexer.ten bootstrap/*/*.ten >SHA256SUMS
 shasum -a 256 -c SHA256SUMS >/dev/null
 env -i PATH='' ./tenon build bootstrap/lexer.ten --entry lexer.start -o smoke
 ./smoke bootstrap/lexer.ten > smoke.tokens
 cmp smoke.tokens ../chain/third/tokens
 rm smoke smoke.tokens
)
echo 'Linux x86_64: repeated self-build, ELF, CLI, diagnostics, resource events and lexer verified'
