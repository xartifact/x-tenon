#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
id=
cleanup(){
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
cp bootstrap/product/delta/{*.ten,*.contract,requests.jsonl,responses.jsonl} "$d/"
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$d/kit.tgz"
cat >"$d/check.sh" <<'CHECK'
set -euo pipefail
(
  cd tenon-cli
  shasum -a 256 -c SHA256SUMS >/dev/null
  ./tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten bootstrap/product/evidence.ten bootstrap/product/impact.ten --entry impact.start -o rebuilt
  cmp impact rebuilt
  test ! -e bootstrap/product/Impact.pm
  src=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten)
  ./tenon build "${src[@]}" bootstrap/{scalars/scalars,emit/emit}.ten --entry emit.start -o regen
  cmp frontend regen
  ./tenon build "${src[@]}" bootstrap/product/{audit,evidence,impact,checked}.ten --entry checked.start -o regen
  cmp checked regen
  ./tenon build bootstrap/{lexer,header/header,names/names,tree/tree}.ten bootstrap/product/{evidence,plan}.ten --entry plan.start -o regen
  cmp plan regen
  ./tenon build bootstrap/{lexer,header/header,names/names,tree/tree}.ten bootstrap/product/frames.ten --entry frames.start -o regen
  cmp frames regen
  mv kernel original
  bash bootstrap/product/worker.sh .
  cmp original kernel
)
cli=./tenon-cli/tenon-contract
"$cli" --incremental shop.contract rules.ten limits.ten <requests.jsonl >result 2>errors
cmp result responses.jsonl
"$cli" --json shop.contract rules.ten limits.ten >full
perl -MJSON::PP -e '
my $j=JSON::PP->new->canonical;
open my $f,"<","full" or die;
my $expected=$j->decode(<$f>);
my @rows=map {$j->decode($_)} <STDIN>;
die unless @rows==22 && $rows[-1]{revision}==12;
die unless $j->encode($expected) eq $j->encode($rows[-1]{facts});' <result
shasum -a 256 result
CHECK
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash -ec 'tar -xzf kit.tgz;bash check.sh')
docker cp "$d/." "$id:/work"
tar -xzf "$1"/tenon-0.2.0-cli-macos-arm64.tar.gz -C "$d"
echo macOS-arm64
(cd "$d" && bash check.sh)
echo Linux-x86_64
docker start -a "$id"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
docker cp "$id:/work/result" "$d/linux"
cmp "$d/linux" "$d/result"
echo 'impact, frontend, checked, plan, frames and kernel binaries reproduced. 12 revisions, 6 rejections and 4 status reads identical across platforms'
