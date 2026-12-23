use crate::{
    Snapshot,
    hir::{Mode, Module, Op, Type},
    mir, native,
};
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    path::Path,
    process::Command,
};

type Fact = (String, usize, u32);

fn expected(m: &Module) -> BTreeSet<Fact> {
    let files: HashMap<_, _> = m.modules.iter().map(|f| (&f.name, &f.snapshot)).collect();
    let mut facts = BTreeSet::new();
    for f in &m.functions {
        for (id, v) in f.values.iter().enumerate() {
            match v.op {
                Op::Move { .. }
                    if f.values
                        .iter()
                        .any(|item| matches!(item.op,Op::Bind{value,..} if value==id)) => {}
                Op::Parameter { .. }
                | Op::Bind { .. }
                | Op::Integer { .. }
                | Op::Boolean { .. }
                | Op::Bytes { .. }
                | Op::Byte { .. }
                | Op::Slice { .. }
                | Op::Add { .. }
                | Op::Subtract { .. }
                | Op::Compare { .. }
                | Op::Call { .. }
                | Op::Stdio { .. }
                | Op::Arg { .. }
                | Op::Length { .. }
                | Op::Zeros { .. }
                | Op::ReadFile { .. } => {}
                _ => continue,
            }
            let ty = match v.ty {
                Type::U64 => 1,
                Type::Bool => 2,
                Type::Unit => 3,
                Type::View => 5,
                Type::Bytes => {
                    let id = match v.op {
                        Op::Bind { value, .. } => Some(value),
                        _ => None,
                    };
                    match &id.map_or(v, |i| &f.values[i]).op {
                        Op::Parameter { index } => match f.params[*index].mode {
                            Mode::Read => 6,
                            Mode::Edit => 7,
                            _ => 4,
                        },
                        _ => 4,
                    }
                }
                _ => panic!("outside corpus"),
            };
            facts.insert((files[&f.module].clone(), v.span.start, ty));
        }
    }
    facts
}

fn compare(exe: &Path, units: &[Snapshot], success: bool) {
    let mut pack = vec![];
    let mut frames = HashMap::new();
    for s in units {
        pack.extend((s.text().len() as u32).to_le_bytes());
        frames.insert(pack.len(), s.id().to_owned());
        pack.extend(s.text().as_bytes());
    }
    let path = exe.with_extension("pack");
    fs::write(&path, pack).unwrap();
    let output = Command::new(exe).arg(path).output().unwrap();
    let (rows, tail) = output.stdout.as_chunks::<17>();
    assert!(tail.is_empty());
    assert!(output.stderr.is_empty(), "{:?}", output.stderr);
    let r = crate::check_files(units);
    let label = units
        .last()
        .unwrap()
        .text()
        .chars()
        .take(160)
        .collect::<String>();
    assert_eq!(r.error.is_none(), success, "{label} {:?}", r.error);
    let mut got = BTreeSet::new();
    let mut error = None;
    for row in rows {
        assert!(error.is_none());
        let word = |i: usize| u32::from_le_bytes(row[i..i + 4].try_into().unwrap());
        let file = frames[&(word(1) as usize)].clone();
        if row[0] != 0 {
            let other =
                (word(9) != 0).then(|| (frames[&(word(9) as usize)].clone(), word(13) as usize));
            error = Some((row[0], file, word(5) as usize, other));
        } else {
            assert!(got.insert((file, word(5) as usize, word(13))))
        }
    }
    if let Some(e) = r.error {
        let code = match e.code {
            "type" => 13,
            "immutable" => 14,
            "missing_return" => 15,
            "range" => 16,
            "unreachable" => 17,
            "profile" => 2,
            "mode" => 18,
            "ownership" => 19,
            "moved" => 20,
            "conflict" => 21,
            "loop_move" => 22,
            _ => panic!("{label} {e:?}"),
        };
        let file = units
            .iter()
            .find(|s| Some(s.file()) == r.file.as_deref())
            .unwrap();
        assert_eq!(
            error,
            Some((
                code,
                file.id().to_owned(),
                e.span.start,
                e.related.as_ref().map(|s| (file.id().to_owned(), s.start))
            )),
            "{label} {e:?}"
        );
        assert_eq!(output.status.code(), Some(code.into()));
    } else {
        assert!(output.status.success(), "{label} {error:?}");
        let want = expected(&r.hir.unwrap());
        let diff = got.symmetric_difference(&want).take(4).collect::<Vec<_>>();
        assert!(
            diff.is_empty(),
            "{label} {} vs {} {diff:?}",
            got.len(),
            want.len()
        );
    }
}
fn units(src: &[&str]) -> Vec<Snapshot> {
    src.iter()
        .enumerate()
        .map(|(i, s)| Snapshot::new(i.to_string(), s.to_string()))
        .collect()
}
#[test]
fn scalars_match_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let paths = [
        "lexer",
        "header/header",
        "names/names",
        "tree/tree",
        "expr/expr",
        "exports/exports",
        "blocks/blocks",
        "bindings/bindings",
        "links/links",
        "scalars/scalars",
    ]
    .map(|n| root.join(format!("bootstrap/{n}.ten")));
    let mut sources = paths
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    // Apply only the candidate token tables when the seed uses the same grammar.
    #[cfg(feature = "comparison-full")]
    {
        for s in &mut sources {
            let text = s
                .text()
                .replace(
                    "    if a == 33",
                    concat!(include_str!("../comparison/pairs.inc"), "    if a == 33"),
                )
                .replace(
                    r#"val comparisons = "< == !=""#,
                    r#"val comparisons = "< == != > <= >=""#,
                );
            *s = Snapshot::new(s.file().into(), text);
        }
    }
    let r = crate::check_files(&sources);
    assert!(r.error.is_none(), "{:?}", r.error);
    let m = r.hir.unwrap();
    let facts = expected(&m);
    eprintln!(
        "10 files {} facts {:?}",
        facts.len(),
        [1, 2, 3, 4, 5, 6, 7].map(|t| facts.iter().filter(|f| f.2 == t).count())
    );
    let prog = mir::lower(&m, "scalars.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("scalars");
    let a = "module a pub fn same(x: U64) -> Bool {return x < 3}";
    let b = "module b pub fn same(x: Bool) -> U64 {if x {return 1} else {return 2}}";
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&prog, &paths, &exe, profile).unwrap();
        compare(&exe, &sources, true);
        access(&exe);
        branches(&exe);
        ranges(&exe);
        #[cfg(feature = "comparison-full")]
        for op in [">", "<=", ">="] {
            compare(
                &exe,
                &units(&[&format!(
                    "module m fn test(a: U64)->Bool {{return a+1{op}9}}"
                )]),
                true,
            );
            compare(
                &exe,
                &units(&[&format!(
                    "module m fn test(a: Bool)->Bool {{return a{op}true}}"
                )]),
                false,
            );
        }
        sources.reverse();
        compare(&exe, &sources, true);
        for body in [
            "fn run() -> U64 {return b.same(a.same(1+2))}",
            "fn f(n: Bool) -> Bool {if n {if n {return true} else {return false}} else {return n}}",
            "fn f() {var n=true while n {n=false} val same=n!=true}",
            "fn f() -> U64 {return 00018446744073709551615}",
            "fn f() {} fn g() {f() val u=f()}",
        ] {
            compare(
                &exe,
                &units(&[a, b, &format!("module app import a import b {body}")]),
                true,
            );
        }
        for body in [
            "fn f(n: Bool)->U64 {if n {return 1} else {return 2} return 3}",
            "fn f(){val n=true+1}",
            "fn f(){val n=2-false}",
            "fn f(){val n=true<false}",
            "fn f(){val n=false==1}",
            "fn f(){val n=1!=true}",
            "fn f(){if 3 {}}",
            "fn f(){while 1+2 {}}",
            "fn f(){val n=2 n=1}",
            "fn f(){var n=2 n=true}",
            "fn f(){var n=true n=1+2}",
            "fn f()->U64{return false}",
            "fn f()->Bool {return 1}",
            "fn f(){return true}",
            "fn f()->U64{if true{return 1}}",
            "fn f()->Bool{while true{return true}}",
            "fn f()->U64{if true {} else {return 2}}",
            "fn f(){a.same(1)}",
            "fn f(){val n=a.same(false)}",
            "fn f(){val n=b.same(3)}",
            "fn f(){val n=b.same(a.same(true))}",
            "fn f(){val n=18446744073709551616}",
            "fn f(aa: read Bytes){val n=byte(aa,true)}",
            "fn g(){} fn f(){if g() {}}",
            "fn g(){} fn f(){val n=g()==g()}",
            "fn f(){val n=zeros(false)}",
            "fn f(){val n=len(3)}",
            "fn f(){val n=1 val b=byte(n,0)}",
            "fn f(){var b=zeros(2) setByte(edit b,1,true)}",
        ] {
            compare(
                &exe,
                &units(&[a, b, &format!("module app import a import b {body}")]),
                false,
            );
        }
    }
}

fn access(exe: &Path) {
    let api = "module api pub fn see(x: read Bytes){} pub fn change(x: edit Bytes){} pub fn sink(x: take Bytes){} pub fn pair(x: read Bytes,y: edit Bytes){} pub fn both(x: read Bytes,y: read Bytes){} pub fn mix(x: take Bytes,y: read Bytes){} pub fn count(x: edit Bytes,n: U64){}";
    for (success, body) in [
        (false, "fn f(){var x=zeros(2) api.count(edit x,len(x))}"),
        (
            false,
            "fn f(){var x=zeros(2) val v=slice(x,0,2) api.count(edit x,byte(v,1))}",
        ),
        (
            true,
            "fn f(){var x=zeros(2) val y=zeros(2) api.count(edit x,len(y)) api.see(x)}",
        ),
        (true, "fn f(x: read Bytes){api.see(x) api.see(read x)}"),
        (
            true,
            "fn f(x: edit Bytes){api.change(edit x) setByte(edit x,0,1)}",
        ),
        (true, "fn f(x: take Bytes){api.see(x) api.sink(take x)}"),
        (
            true,
            "fn f(){var x=zeros(2) val v=slice(x,0,2) api.both(x,v) api.change(edit x) api.sink(take x)}",
        ),
        (
            true,
            "fn f(){val x=zeros(3) val v=slice(x,0,1) val y=v api.see(y) release(take x)}",
        ),
        (
            true,
            "fn f(){val x=zeros(4) var y=moveBytes(take x) setByte(edit y,0,1) release(take y)}",
        ),
        (
            true,
            "fn f(){val x=zeros(1) var y=zeros(2) api.pair(x,edit y)}",
        ),
        (false, "fn f(x: edit Bytes){api.sink(take x)}"),
        (false, "fn f(x: take Bytes){api.change(edit x)}"),
        (false, "fn f(x: read Bytes){api.change(edit x)}"),
        (false, "fn f(x: read Bytes){api.sink(take x)}"),
        (false, "fn f(x: read Bytes){setByte(edit x,0,1)}"),
        (false, "fn f(x: read Bytes){release(take x)}"),
        (
            false,
            "fn f(){val x=zeros(2) val v=slice(x,0,1) api.sink(take v)}",
        ),
        (
            false,
            "fn f(){val x=zeros(2) val v=slice(x,0,1) setByte(edit v,0,1)}",
        ),
        (false, "fn f(){val x=zeros(2) api.change(x)}"),
        (false, "fn f(){var x=zeros(2) api.change(read x)}"),
        (false, "fn f(){val x=zeros(2) api.see(take x)}"),
        (false, "fn f(){val x=zeros(2) api.sink(x)}"),
        (false, "fn f(){val x=zeros(2) val y=x}"),
        (false, "fn f(){val x=zeros(2) api.sink(take x) api.see(x)}"),
        (
            false,
            "fn f(){val x=zeros(2) release(take x) release(take x)}",
        ),
        (
            false,
            "fn f(){val x=zeros(2) val y=moveBytes(take x) val n=byte(x,0)}",
        ),
        (
            false,
            "fn f(){val x=zeros(2) val v=slice(x,0,1) release(take x) api.see(v)}",
        ),
        (
            false,
            "fn f(){val x=zeros(2) val v=slice(x,0,1) val w=slice(v,0,1) api.sink(take x) val n=len(w)}",
        ),
        (false, "fn f(){var x=zeros(2) api.pair(x,edit x)}"),
        (false, "fn f(){var x=zeros(2) api.mix(take x,x)}"),
        (
            false,
            "fn f(){var x=zeros(2) val v=slice(x,0,1) api.pair(v,edit x)}",
        ),
        (
            false,
            "fn f(){var x=zeros(2) setByte(edit x,0,1) api.sink(take x) setByte(edit x,1,2)}",
        ),
        (false, "fn f(){val x=zeros(2) val n=len(edit x)}"),
        (false, "fn f(){val x=arg(0) api.sink(take x)}"),
    ] {
        compare(
            exe,
            &units(&[api, &format!("module demo import api {body}")]),
            success,
        );
    }
}

fn branches(exe: &Path) {
    let api = "module api pub fn see(x: read Bytes){} pub fn change(x: edit Bytes){} pub fn sink(x: take Bytes){} pub fn stop(x: take Bytes)->Bool{return false}";
    for (success, body) in [
        (true, "if c {api.sink(take x)} else {release(take x)}"),
        (true, "if c {api.sink(take x)} else {api.see(x)}"),
        (true, "if c {api.sink(take x) return 1} api.see(x)"),
        (
            true,
            "if c {api.see(x)} else {release(take x) return 1} api.see(x)",
        ),
        (true, "if c {if c {release(take x) return 2}} api.see(x)"),
        (true, "while c {release(take x) return 1} api.see(x)"),
        (
            true,
            "while c {if c {api.sink(take x) return 2}} api.see(x)",
        ),
        (
            true,
            r#"while c {val local="a" release(take local)} api.see(x)"#,
        ),
        (
            true,
            "while c {val v=slice(x,0,1) api.see(v) api.change(edit x)}",
        ),
        (
            true,
            "if c {val v=slice(x,0,1) api.see(v)} while c {api.change(edit x)}",
        ),
        (
            true,
            "val v=slice(x,0,1) while c {api.change(edit x) return 1} api.see(v)",
        ),
        (
            true,
            "val v=slice(x,0,1) while c {if c {api.change(edit x) return 1}} api.see(v)",
        ),
        (false, "if c {api.sink(take x)} api.see(x)"),
        (
            false,
            "if c {api.sink(take x)} else {release(take x)} api.see(x)",
        ),
        (false, "if c {api.sink(take x)} else {return 1} api.see(x)"),
        (false, "if c {return 1} else {release(take x)} api.see(x)"),
        (
            false,
            "if c {if c {release(take x)} else {api.sink(take x)}} else {api.see(x)} api.see(x)",
        ),
        (
            false,
            "val v=slice(x,0,1) if c {release(take x)} api.see(v)",
        ),
        (false, "while c {api.sink(take x)}"),
        (false, "while c {if c {release(take x)}}"),
        (false, "while false {release(take x)}"),
        (false, "while c {while c {api.sink(take x)}}"),
        (false, "while api.stop(take x) {}"),
        (false, "while api.stop(take x) {return 1} api.see(x)"),
        (false, "val v=slice(x,0,1) while c {api.change(edit x)}"),
        (false, "val v=slice(x,0,1) while c {setByte(edit x,0,1)}"),
        (
            false,
            "val v=slice(x,0,1) while c {if c {api.change(edit x)}}",
        ),
        (
            false,
            "val v=slice(x,0,1) while c {api.change(edit x) release(take x)}",
        ),
    ] {
        compare(
            exe,
            &units(&[
                api,
                &format!(
                    "module app import api fn run(c: Bool)->U64 {{var x=zeros(3) {body} return 0}}"
                ),
            ]),
            success,
        )
    }
}

fn ranges(exe: &Path) {
    for (success, body) in [
        (true, "setByte(edit x,0,9) see(v)"),
        (true, "setByte(edit x,3,9) see(v)"),
        (true, "see(v) setByte(edit x,1,9)"),
        (true, "val w=slice(v,1,2) setByte(edit x,1,9) see(w)"),
        (true, "val w=slice(v,1,1) setByte(edit x,i,9) see(w)"),
        (true, "if c {setByte(edit x,1,9)} else {see(v)}"),
        (true, "if c {setByte(edit x,1,9) return 2} see(v)"),
        (true, "setByte(edit x,1,9) val w=slice(x,1,3) see(w)"),
        (true, "val n=len(v)+1 setByte(edit x,n,9) see(v)"),
        (true, "val n=len(x)-1 setByte(edit x,n,9) see(v)"),
        (true, "setByte(edit x,0,byte(v,0))"),
        (false, "setByte(edit x,1,9) see(v)"),
        (false, "setByte(edit x,i,9) see(v)"),
        (false, "var n=0 setByte(edit x,n,9) see(v)"),
        (false, "val w=v setByte(edit x,2,9) see(w)"),
        (false, "val w=slice(v,1,2) setByte(edit x,2,9) see(w)"),
        (false, "val w=slice(v,1,3) setByte(edit x,0,9) see(w)"),
        (false, "change(edit x) see(v)"),
        (false, "setByte(edit x,1,9) setByte(edit x,2,9) see(v)"),
        (false, "if c {setByte(edit x,1,9)} else {see(v)} see(v)"),
        (
            false,
            "if c {setByte(edit x,1,9)} else {setByte(edit x,2,9)} see(v)",
        ),
        (false, "setByte(edit x,1,byte(v,0))"),
        (false, "setByte(edit x,len(x),9)"),
        (false, "setByte(edit x,0,byte(v,len(v)))"),
    ] {
        compare(
            exe,
            &units(&[&format!(
                r#"module app fn run(c: Bool,i: U64)->U64 {{var x="abcd" val v=slice(x,1,3) {body} return 0}} fn see(x: read Bytes){{}} fn change(x: edit Bytes){{}}"#
            )]),
            success,
        )
    }
}
