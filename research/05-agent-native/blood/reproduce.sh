#!/bin/bash
# macOS arm64. Download into a disposable directory. No installation.
set -euo pipefail
export LC_ALL=C
[[ $(uname -sm) == 'Darwin arm64' ]]
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
cd -P .
archive=bjq-0.1.1-macos-arm64.tar.gz
curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 "https://blood-lang.org/releases/bjq/v0.1.1/$archive" -o "$archive"
echo "925d9e7f916bc19da97105fc5376711c7f9c6b9102b64bdc4a0285b6b08f550f  $archive" | shasum -a 256 -c -
tar -xOf "$archive" bjq > bjq
chmod 700 bjq
run_bjq() {
  env -i LC_ALL=C /usr/bin/sandbox-exec -p '(version 1)(deny default)(import "system.sb")(allow process-exec)(allow file-map-executable)(allow file-read-metadata)(allow file-read* (subpath "/usr") (subpath "/System") (subpath "/private/var/db/dyld") (subpath "/dev") (literal "'"$PWD"'/bjq"))(allow sysctl-read)(allow mach-lookup)(allow file-write-data (subpath "/dev") (subpath "'"$PWD"'"))' "$PWD/bjq" "$@"
}
sw_vers -productVersion
uname -sm
jq --version
run_bjq --version
cat > input <<'DATA'
{"id":1,"user":{"name":"Ada"}}
{"id":2,"user":null}
{"id":3}
{"id":4,"user":{"name":null}}
{"id":5,"user":{"name":""}}
DATA
cat input
for q in '.user.name' '[.id,has("user"),.user.name]' 'select(.user != null) | .user.name' '.user.name // "unknown"' 'paths'; do
  echo "filter=$q"
  for bin in jq run_bjq; do
    code=0
    "$bin" -c "$q" < input > "$bin.out" 2> "$bin.err" || code=$?
    echo "$bin exit=$code"
    cat "$bin.out" "$bin.err"
  done
  if cmp -s jq.out run_bjq.out; then echo stdout=same; else echo stdout=different; fi
done
