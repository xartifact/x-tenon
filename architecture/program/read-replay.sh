#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
: "${MODEL:?set MODEL to the local GGUF path}"
: "${1:?supply a new JSONL output path}"
echo "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046  $MODEL" | shasum -a 256 -c -
tmp=$(mktemp -d)
llama-server -m "$MODEL" --host 127.0.0.1 --port 18716 -c 4096 -np 1 >"$tmp/server.log" 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; rm -rf "$tmp"' EXIT
for ((i=0; i<90; i++)); do
  kill -0 "$pid" || { tail "$tmp/server.log"; exit 1; }
  if lsof -nP -a -p "$pid" -iTCP:18716 -sTCP:LISTEN >/dev/null && curl -fs http://127.0.0.1:18716/health >/dev/null; then
    bun read-bench.ts "$1"
    bun read-score.ts "$1"
    exit 0
  fi
  sleep 1
done
tail "$tmp/server.log"
exit 1
