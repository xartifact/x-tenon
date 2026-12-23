package Impact;
use strict;
use warnings;
use Digest::SHA qw(sha256_hex);

sub read_bytes {
    my ($path) = @_;
    open my $fh, '<:raw', $path or die "input unavailable\n";
    local $/;
    return scalar <$fh>;
}

# Offsets are local to one linked pack. Compare qualified names and actual
# linked targets, never offsets. The result observation runs for every row.
sub graph {
    my ($dir) = @_;
    my $pack = read_bytes("$dir/pack");
    my (%nodes,%identity,@ranges,@edges);
    for (split /\n/, read_bytes("$dir/graph")) {
        my ($kind,$name,$start,$end) = split;
        if ($kind eq 'E') { push @edges, [$name,$start]; next }
        die "bad range\n" unless $start < $end && $end <= length $pack;
        my $id = $kind eq 'R' ? "\@$name" : $name;
        die "duplicate identity\n" if exists $nodes{$id};
        $identity{$start} = $id;
        push @ranges, [$start,$end,$id];
        $nodes{$id} = {text=>sha256_hex(substr($pack,$start,$end-$start)),deps=>[]};
    }
    die "missing observation\n" unless exists $nodes{'@result'};
    @ranges = sort {$a->[0]<=>$b->[0]} @ranges;
    my $i = 0;
    for my $edge (sort {$a->[0]<=>$b->[0]} @edges) {
        my ($site,$origin) = @$edge;
        $i++ while $i < @ranges && $ranges[$i][1] <= $site;
        next if $i >= @ranges || $site < $ranges[$i][0];
        # Local variables and the policy input are internal to the definition.
        next unless exists $identity{$origin};
        push @{$nodes{$ranges[$i][2]}{deps}},$identity{$origin};
    }
    for my $id (keys %nodes) {
        my $node=$nodes{$id};
        push @{$node->{deps}},'@result' if $id =~ /^@/ && $id ne '@result';
        $node->{digest}=sha256_hex(join("\0",$node->{text},@{$node->{deps}}));
    }
    return \%nodes;
}

sub rules {
    my ($nodes)=@_;
    return sort map {substr($_,1)} grep {/^@/ && $_ ne '@result'} keys %$nodes;
}

sub plan {
    my ($old,$new)=@_;
    my (%changed,%reverse,%dirty);
    for my $id (keys %$old,keys %$new) {
        $changed{$id}=1 if !$old->{$id} || !$new->{$id} ||
            $old->{$id}{digest} ne $new->{$id}{digest};
    }
    for my $id (keys %$new) {
        for my $dep (@{$new->{$id}{deps}}) { push @{$reverse{$dep}},$id }
    }
    my @q = keys %changed;
    while (@q) {
        my $id=pop @q;
        next if $dirty{$id}++;
        push @q,@{$reverse{$id} || []};
    }
    my @rules=rules($new);
    my @invalid=grep {$dirty{"\@$_"}} @rules;
    # A selected predicate may read an earlier predicate. Include that
    # prerequisite in the generated program and count its actual execution.
    my %run;
    @q=@invalid;
    while (@q) {
        my $name=pop @q;
        next if $run{$name}++;
        push @q,map {substr($_,1)} grep {/^@/ && $_ ne '@result'} @{$new->{"\@$name"}{deps}};
    }
    return {changed=>[sort grep {!/^@/} keys %changed],
            affected=>[sort grep {!/^@/ && $new->{$_}} keys %dirty],
            invalidated=>\@invalid, evaluated=>[sort keys %run],
            reused=>[grep {!$run{$_}} @rules],
            retired=>[grep {!$new->{"\@$_"}} rules($old)]};
}
1;
