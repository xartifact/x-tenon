use strict;
use warnings;
use File::Temp;
use IPC::Open2;
use IO::Handle;
use JSON::PP;
use Digest::SHA qw(sha256_hex);
use Encode qw(encode);
my $root=shift;
my $reuse_native=@ARGV && $ARGV[0] eq '--reuse-native';
if ($reuse_native) {
    shift;
    die "input\n" unless @ARGV;
    require "$root/bootstrap/product/Policy.pm";
}
my @paths=@ARGV;
my $json=JSON::PP->new->canonical->utf8;
$|=1;

sub invoke {
    my ($stage,@args)=@_;
    open my $fh,'-|',@args or die "$stage\n";
    local $/;
    my $out=<$fh>;
    close $fh or die "$stage\n";
    return $out;
}
sub write_file {
    my ($file,$data)=@_;
    open my $fh,'>:raw',$file or die "write\n";
    print $fh $data or die "write\n";
    close $fh or die "write\n";
}
# The host transports byte snapshots and serializes the public protocol.
# Dependency closure, prerequisite selection and interval algebra live in Tenon.
sub read_bytes {
    my ($path)=@_;
    open my $fh,'<:raw',$path or die "input\n";
    local $/;
    return scalar <$fh>;
}
my $pid=open2(my $in,my $out,"$root/kernel");
$out->autoflush(1);
$SIG{PIPE}='IGNORE';
END {
    local $?; # Reaping the worker must not mask a fatal transport error.
    if ($pid) {
        close $out;
        close $in;
        waitpid($pid,0);
    }
}
sub rpc {
    my ($stage,$op,@blobs)=@_;
    print $out $op,map {pack('N',length $_).$_} @blobs or die "kernel\n";
    my $body='';
    while (defined(my $row=<$in>)) {
        return $body if $row eq ".0\n";
        die "$stage\n" if $row =~ /^\./;
        $body.=$row;
    }
    die "kernel\n";
}
sub planning {
    my ($dir)=@_;
    my $out=rpc('plan','P',read_bytes("$dir/graph"),read_bytes("$dir/pack"));
    my %plan=map {$_=>[]} qw(changed affected retired invalidated evaluated reused);
    my $mask;
    for (split /\n/,$out) {
        my ($kind,$value)=split;
        if ($kind eq 'mask') { $mask=$value; next }
        die "plan\n" unless exists $plan{$kind};
        push @{$plan{$kind}},$value;
    }
    @$_=sort @$_ for values %plan;
    die "mask\n" unless defined $mask && $mask =~ /\A[01]{1,30}\z/;
    return (\%plan,$mask);
}
sub encode_set {
    my ($ranges)=@_;
    return 257 unless defined $ranges;
    return join(' ',scalar @$ranges, map {@$_} @$ranges);
}
sub difference {
    my ($old,$new)=@_;
    my %names=map {$_=>1} (keys %$old,keys %$new);
    my $wire=join('',map {join(' ',$_,encode_set($old->{$_}),encode_set($new->{$_}))."\n"} sort keys %names);
    my $out=rpc('diff','D',$wire);
    my %groups=map {$_=>{}} qw(facts added resolved persisting retired);
    my $failed;
    for (split /\n/,$out) {
        my ($kind,$name,$lo,$hi)=split;
        if ($kind eq 'failed') { $failed=0+$name; next }
        die "diff\n" unless exists $groups{$kind};
        push @{$groups{$kind}{$name}},[0+$lo,0+$hi];
    }
    die "diff\n" unless defined $failed;
    my $contracts=delete $groups{facts};
    return ({failed=>$failed,contracts=>$contracts},\%groups);
}
# Immutable entries are reachable only from a successfully committed state.
# Keep the input, journal and parameter file outside the retained directory.
sub execute_policy {
    my ($tmp,$digest,$mask,$pool)=@_;
    my $c="$tmp/review/policy.c";
    my ($key,$source,$values)=$reuse_native ? Policy::template(read_bytes($c)) : ();
    if (!defined $key) {
        invoke('build','/usr/bin/clang','-std=c11','-O1',$c,'-o',"$tmp/run");
        return (invoke('execute',"$tmp/run",$mask),$pool);
    }
    my ($entry)=grep {$_->{key} eq $key} @$pool;
    if ($entry) {
        my $file="$entry->{dir}/run";
        $entry=undef unless -f $file && !-l $file && -x $file &&
            sha256_hex(read_bytes($file)) eq $entry->{hash};
    }
    if (!$entry) {
        my $dir=File::Temp->newdir();
        write_file("$tmp/native.c",$source."\n".read_bytes("$root/bootstrap/product/invoke.c"));
        invoke('build','/usr/bin/clang','-std=c11','-O1',"$tmp/native.c",'-o',"$dir/run");
        $entry={key=>$key,dir=>$dir,hash=>sha256_hex(read_bytes("$dir/run"))};
    }
    write_file("$tmp/values","$key $digest $mask\n".$values);
    my $rows=invoke('execute',"$entry->{dir}/run",$mask,$digest,"$tmp/values");
    my @next=($entry,grep {$_->{key} ne $key} @$pool);
    pop @next if @next>4;
    return ($rows,\@next);
}
sub validate {
    my ($old,$sources,$revision)=@_;
    my $frame=join('',map {pack('N',length $_).$_} @$sources);
    die "size\n" if length($frame)>1048576;
    my $digest=sha256_hex($frame);
    my $mode=rpc('snapshot','H',$digest);
    die "kernel\n" unless $mode eq "2\n" || $mode eq "5\n";
    if ($mode eq "5\n") {
        my %plan=map {$_=>[]} qw(changed affected retired invalidated evaluated);
        $plan{reused}=[sort keys %{$old->{facts}}];
        my $summary=$old->{reply}{facts};
        my $reply={revision=>$revision,snapshot=>$digest,plan=>\%plan,
            facts=>$summary,delta=>{added=>{},resolved=>{},retired=>{},persisting=>$summary->{contracts}}};
        return {%$old,revision=>$reply->{revision},reply=>$reply};
    }
    my $tmp=File::Temp->newdir();
    my $dir="$tmp/review";
    {
        my $src="$tmp/input";
        write_file($src,$sources->[0]);
        my @files=("$tmp/business");
        write_file($files[0],invoke('strip',"$root/contract",'strip',$src,'all'));
        for my $i (1..$#$sources) {
            push @files,"$tmp/m$i";
            write_file($files[-1],$sources->[$i]);
        }
        my $decl="$tmp/decl";
        write_file($decl,invoke('contract',"$root/contract",'policy',$src,'all'));
        invoke('check',"$root/tenon-explore",'--inspect',"$tmp/review",$decl,@files);
    }
    my ($plan,$mask)=planning($dir);
    my %facts=map {$_=>$old->{facts}{$_}} @{$plan->{reused}};
    my @run=@{$plan->{evaluated}};
    my $pool=$old->{pool} // [];
    if (@run) {
        my $rows;
        ($rows,$pool)=execute_policy($tmp,$digest,$mask,$pool);
        my @actual=($rows =~ /\A([^\n]+)/);
        die "columns\n" unless @actual;
        my @keys=sort ($actual[0] =~ /\trequire\.([a-zA-Z0-9_]+)=/g);
        die "columns\n" unless join(' ',@keys) eq join(' ',@run);
        write_file("$tmp/rows",$rows);
        my $result=$json->decode(invoke('summary',"$root/compact",'--json',"$tmp/rows"));
        $facts{$_}=$result->{contracts}{$_} || [] for @run;
    }
    die "incomplete\n" if grep {!defined $_} values %facts;
    my ($summary,$delta)=difference($old->{facts},\%facts);
    my $reply={revision=>$revision,snapshot=>$digest,plan=>$plan,
        facts=>$summary,delta=>$delta};
    return {revision=>$revision,pool=>$pool,
            facts=>\%facts,sources=>$sources,reply=>$reply};
}
sub disk { return [map {read_bytes($_)} @paths] }
sub reserve {
    my ($base)=@_;
    die "stale\n" unless defined($base) && !ref($base) && $base =~ /\A(?:0|[1-9][0-9]{0,9})\z/ && $base<=4294967295;
    my $revision=rpc('stale','B',pack('V',$base));
    die "kernel\n" unless $revision =~ /\A[0-9]+\n\z/;
    return 0+$revision;
}
my $state=validate({facts=>{}},disk(),reserve(0));
my $initial=$json->encode($state->{reply});
rpc('commit','C');
print $initial,"\n";
while (defined(my $line=<STDIN>)) {
    my $response=eval {
        die "frame\n" unless length($line)<=8388608 && $line =~ /\n\z/;
        my $request=eval { $json->decode($line) };
        die "request\n" unless ref($request) eq 'HASH';
        my $op=$request->{op} // '';
        if ($op eq 'status') { $json->encode($state->{reply}) }
        else {
            my $revision=reserve($request->{base});
            my $sources;
            if ($op eq 'refresh') { $sources=disk() }
            elsif ($op eq 'edit') {
                my $edits=$request->{files};
                die "files\n" unless ref($edits) eq 'HASH' && keys %$edits;
                $sources=[@{$state->{sources}}];
                for my $i (keys %$edits) {
                    die "index\n" unless $i =~ /\A(?:0|[1-9][0-9]*)\z/ && $i<@$sources;
                    die "contents\n" if ref($edits->{$i}) || !defined $edits->{$i};
                    $sources->[$i]=encode('UTF-8',$edits->{$i});
                }
            } else { die "operation\n" }
            my $next=validate($state,$sources,$revision);
            my $out=$json->encode($next->{reply});
            rpc('commit','C');
            $state=$next;
            $out;
        }
    };
    if ($@) {
        my $reason=$@ =~ /\A([a-z]+)\n\z/ ? $1 : 'validation';
        rpc('abort','A');
        $response=$json->encode({error=>$reason,revision=>$state->{revision}});
    }
    print $response,"\n";
}
