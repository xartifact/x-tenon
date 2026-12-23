#!/bin/bash
set -euo pipefail
kit=$(cd "$1" && pwd)
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cd "$d"
cp "$base"/{shop.contract,rules.ten,limits.ten} .
inspect(){
  "$kit/contract" strip shop.contract all >business
  "$kit/contract" policy shop.contract all >decl
  "$kit/tenon-explore" --inspect "$1" decl business rules.ten limits.ten
}
inspect original
{ echo '// relocate';cat limits.ten; } >moved
mv moved limits.ten
inspect moved
sed 's/n + 1/n + 2/' limits.ten >other
mv other limits.ten
inspect other
sed 's/n < 250/n < 245/' limits.ten >leaf
mv leaf limits.ten
inspect leaf
perl -I"$base" -MImpact -MJSON::PP -e '
my $json=JSON::PP->new->canonical;
sub plan {Impact::plan(Impact::graph($_[0]),Impact::graph($_[1]))}
die if @{plan("original","moved")->{evaluated}};
my $other=plan("moved","other");
die unless join(",",@{$other->{changed}}) eq "limits.unused" && !@{$other->{evaluated}};
my $leaf=plan("other","leaf");
die unless join(",",@{$leaf->{affected}}) eq "limits.accept,rules.accept" && join(",",@{$leaf->{evaluated}}) eq "ceiling,preferred" && join(",",@{$leaf->{reused}}) eq "floor";
print $json->encode($leaf),"\n"'
