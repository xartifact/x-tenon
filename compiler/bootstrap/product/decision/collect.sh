#!/bin/bash
set -euo pipefail
root=$1
base=$(cd "$(dirname "$0")" && pwd)
for name in shipping limits split trial;do
  libs=("$base/business.ten")
  if [[ $name == split ]];then libs=("$base/rates.ten" "$base/reserve.ten");fi
  "$root/tenon-explore" "${2:---run}" "$base/$name.decision" "${libs[@]}"
done
