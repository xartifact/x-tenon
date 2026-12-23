package Policy;
use strict;
use warnings;
use Digest::SHA qw(sha256_hex);

# Match only scalar literal declarations emitted by emit.literal. Leave every
# identifier, type, operator, call, byte store and control-flow edge untouched.
sub template {
    my ($c)=@_;
    my @values;
    $c =~ s{^(U t[0-9]{7}=)([0-9]{1,20})ULL;$}{
        my ($prefix,$value)=($1,$2);
        my $slot=scalar @values;
        push @values,$value;
        $prefix."tn_values[$slot];"
    }gme;
    return unless @values && @values<=4096;
    my $key=sha256_hex("native-v1\0".$c);
    my $head="#define TN_COUNT ".scalar(@values)."\n#define TN_KEY \"$key\"\n";
    $head.="static unsigned long long tn_values[TN_COUNT];\n#define main tn_program\n";
    return ($key,$head.$c,join('',map {"$_\n"} @values));
}
1;
