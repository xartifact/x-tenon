#!/bin/bash
set -euo pipefail
cli=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cd "$d"
echo app.start >Tenon.pkg
files=()
prev=
for ext in tenon xt tn xtn tnn te xn t ten; do
  file="part.$ext"
  mod="m$ext"
  fn=value
  if [[ $ext == ten ]];then mod=app; fn=start; file=main.ten; fi
  if [[ -z $prev ]];then
    echo "module $mod pub fn value() -> U64 { return 34 }" >"$file"
  else
    echo "module $mod import $prev pub fn $fn() -> U64 { return $prev.value() + 1 }" >"$file"
  fi
  echo "$file" >>Tenon.pkg
  files+=("$file")
  prev=$mod
done
echo 'TRACE START' > unrelated.xt
echo 'module unrelated 1.0;' > unrelated.te
"$cli" check "${files[@]}" --entry app.start
"$cli" lock
"$cli" check --locked
"$cli" build --locked -o mixed
code=0
./mixed || code=$?
test "$code" = 42
echo 'mixed .ten entry and all eight alternatives, explicit and locked, exit 42'
