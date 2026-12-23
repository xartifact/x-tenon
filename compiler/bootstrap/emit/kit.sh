#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=$1
archive=$2
test ! -e "$archive"
cmp "$stage/second/tenon" "$stage/third/tenon"
cmp "$stage/second/compiler.c" "$stage/third/compiler.c"
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
kit="$d/tenon-bootstrap"
mkdir -p "$kit/bootstrap/emit"
cp ../LICENSE "$stage/third/tenon" "$stage/third/compiler.c" "$kit"
cp bootstrap/emit/KIT.md "$kit/README.md"
cp bootstrap/emit/{selfhost.sh,trace.h} "$kit/bootstrap/emit"
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
for file in "${files[@]}";do
  mkdir -p "$kit/${file%/*}"
  cp "$file" "$kit/$file"
done
(
 cd "$kit"
 shasum -a 256 README.md LICENSE tenon compiler.c bootstrap/emit/{selfhost.sh,trace.h} "${files[@]}" >SHA256SUMS
)
COPYFILE_DISABLE=1 tar -czf "$archive" -C "$d" tenon-bootstrap
