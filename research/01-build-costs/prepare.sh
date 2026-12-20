#!/bin/bash
set -euo pipefail
: "${D:?empty temporary directory required}"
[[ -d "$D" && ! -e "$D/rg" && ! -e "$D/home" ]]
curl -fLsS https://codeload.github.com/BurntSushi/ripgrep/tar.gz/refs/tags/15.1.0 -o "$D/rg.tgz"
echo "046fa01a216793b8bd2750f9d68d4ad43986eb9c0d6122600f993906012972e8  $D/rg.tgz" | shasum -a 256 -c -
mkdir "$D/rg"
tar xzf "$D/rg.tgz" -C "$D/rg" --strip-components=1
export CARGO_HOME="$D/home"
for m in fixture "$D/rg"; do
  cargo fetch --locked --target aarch64-apple-darwin --manifest-path "$m/Cargo.toml"
done
bash setup.sh
