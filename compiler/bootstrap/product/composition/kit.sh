#!/bin/bash
# Execute in a temporary directory containing an unpacked tenon-cli kit.
set -euo pipefail
cd tenon-cli
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
args=("${files[@]}" --entry emit.start)
at(){
  LC_ALL=C awk -v name="$1" 'index($0,"pub fn " name "(")==1 {print n+7;exit} {n+=length+1}' "$2"
}
node=$(at node "${files[4]}")
append=$(at append "${files[4]}")
snap=$(./tenon query "${args[@]}" --at "${files[4]}" "$node" | sed -E 's/.*"snapshot":"([^"]+)".*/\1/')
printf 'compose %s 5:%s rename append;5:%s rename parseExpr;5:%s swap 3 4\n' "$snap" "$node" "$append" "$node" |
  ./tenon serve "${args[@]}" --incremental >../reply
if [[ -f ../choices ]];then
  # Original name keys and the exact response accepted in the numbered arm.
  printf 'choices %s node append\npick %s 237 append;236 3 4;272 parseExpr\n' "$snap" "$snap" |
    ./tenon serve "${args[@]}" --incremental >../numbered
  tail -1 ../reply >../from-sites
  tail -1 ../numbered >../from-ids
  cmp ../from-sites ../from-ids
  echo "numbered compiler transaction matched explicit sites"
fi
for i in 4 6;do
  sed -E 's/append\(/parseExpr(/g;s/node\(([^,]+, [^,]+, )([^,]+), ([^,]+), /append(\1\3, \2, /g' "${files[i]}" >"../new$i"
  files[i]="../new$i"
done
./tenon emit "${files[@]}" --entry emit.start -o ../compiler.c
digest=$(shasum -a 256 ../compiler.c | cut -d' ' -f1)
grep -q "\"cSha256\":\"$digest\"" ../reply
{
  printf TNP1
  for file in "${files[@]}";do
    n=$(wc -c <"$file")
    for shift in 0 8 16 24;do printf "\\$(printf '%03o' "$(( (n >> shift) & 255 ))")";done
    cat "$file"
  done
} >../edited.pack
cd ..
for gen in second third;do
  /usr/bin/clang -O1 -std=c11 compiler.c -o tenon
  ./tenon edited.pack emit >next.c
  cmp compiler.c next.c
  mv tenon "$gen"
  mv next.c compiler.c
done
cmp second third
echo "composed compiler: $digest, second/third identical"
