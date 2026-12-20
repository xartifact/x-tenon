#!/bin/bash
set -euo pipefail
export PATH=$(echo /nix/store/*-nix-2.32.4/bin):$PATH
export NIX_REMOTE='local?root=/lab'
export NIX_CONFIG='build-users-group =
sandbox = false'
nix --version
mkdir -p /lab /work
cd /work
for file in alpha beta; do dd if=/dev/zero of="$file" bs=1048576 count=1 status=none; done
a=$(nix-store --add alpha)
b=$(nix-store --add beta)
again=$(nix-store --add alpha)
echo "a=$a b=$b again=$again"
[[ "$a" == "$again" && "$a" != "$b" ]]
nix-store --add-root /work/keep --realise "$a"
stat -c '%n bytes=%s inode=%i nlink=%h' /lab$a /lab$b
nix-store --optimise
stat -c '%n bytes=%s inode=%i nlink=%h' /lab$a /lab$b
[[ /lab$a -ef /lab$b ]]
nix-store --gc --print-dead
nix-store --gc
test -f /lab$a && test ! -f /lab$b
rm /work/keep
nix-store --gc
test ! -f /lab$a
echo verified
