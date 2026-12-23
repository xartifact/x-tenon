#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
/usr/bin/clang -std=c11 -O1 "$base/executor.c" -ldl -o "$1"
