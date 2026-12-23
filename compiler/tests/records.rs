use tenon::{Snapshot, check_files, hir::Source, mir, native};
const STREAM: &str = include_str!("../records/stream.ten");
const RELAY: &str = include_str!("../records/relay.ten");
const READER: &str = include_str!("../records/reader.ten");
fn program(stream: &str, relay: &str, reader: &str) -> tenon::Report {
    let files = [("reader", reader), ("relay", relay), ("stream", stream)]
        .map(|(name, s)| Snapshot::new(name.into(), s.into()));
    check_files(&files)
}
fn check(src: &str) -> tenon::Report {
    Snapshot::new("unit".into(), src.into()).check()
}

#[test]
fn contract_preserves_field_identity() {
    let r = program(STREAM, RELAY, READER);
    let m = r.hir.unwrap();
    let fun = |name: &str| m.functions.iter().find(|f| f.name == name).unwrap();
    assert_eq!(
        fun("decode").sources,
        vec![
            vec![Source { param: 0, field: 0 }],
            vec![Source { param: 1, field: 0 }]
        ]
    );
    assert_eq!(
        fun("forward").sources,
        vec![
            vec![Source { param: 0, field: 0 }],
            vec![Source { param: 0, field: 1 }]
        ]
    );
    let ir = native::llvm(&mir::lower(&m, "reader.start").unwrap());
    assert_eq!(ir.matches("call [2 x {ptr, i64}]").count(), 2);
    for forbidden in ["@malloc", "@memcpy", "@memmove", "private global"] {
        assert!(!ir.contains(forbidden));
    }
    let swapped = RELAY.replace("return p", "return Frame(p.body,p.meta)");
    assert_eq!(
        program(STREAM, &swapped, READER).error.unwrap().code,
        "source"
    );
    let corrected = swapped.replace("from p", "from (body:p.meta,meta:p.body)");
    assert_eq!(
        program(STREAM, &corrected, READER).error.unwrap().code,
        "conflict"
    );
}

#[test]
fn expanded_contract_invalidates_only_affected_uses() {
    let expanded = STREAM.replace("body: y", "body: x | y");
    let r = program(&expanded, RELAY, READER);
    assert_eq!(r.file.as_deref(), Some("reader"));
    let e = r.error.unwrap();
    assert_eq!(e.code, "conflict");
    assert_eq!(&READER[e.span], "prefix");
    assert_eq!(&READER[e.related.unwrap()], "body");
    assert!(
        program(&STREAM.replace("meta: x", "meta: y | x"), RELAY, READER)
            .hir
            .is_some()
    );
    let repaired = READER
        .replace("release(take prefix)", "")
        .replace("return n", "release(take prefix) return n");
    assert!(program(&expanded, RELAY, &repaired).hir.is_some());
    for use_site in [
        "val both=relay.forward(item)",
        "val alias=item",
        "val h=item.meta",
        "val { meta }=item",
        "val z=byte(item.meta,0)",
    ] {
        let src = READER.replace("val { body }", &format!("{use_site} val {{ body }}"));
        assert_eq!(
            program(STREAM, RELAY, &src).error.unwrap().code,
            "conflict",
            "{use_site}"
        );
    }
}

#[test]
fn detects_missing_duplicate_and_unknown_contracts() {
    for (from, code) in [
        ("", "source"),
        ("from (meta:x)", "source"),
        ("from (meta:x,meta:y)", "source"),
        ("from (meta:x,body:y|y)", "source"),
        ("from (meta:x,body:z)", "source"),
        ("from (meta:x,nope:y)", "field"),
        ("from (body:x,meta:y)", "source"),
        ("from x", "source"),
    ] {
        let s = STREAM.replace("from (meta: x, body: y)", from);
        assert_eq!(check(&s).error.unwrap().code, code, "{s}");
    }
    for (src, code) in [
        ("pub view struct P{a:Bytes,a:Bytes}", "duplicate"),
        ("fn f(x:take Bytes)->view Bytes from x{return x}", "source"),
        (
            "fn f(x:read Bytes)->view Bytes{val temp=\"X\" return slice(temp,0,1)}",
            "local_escape",
        ),
        (
            "pub view struct P{a:Bytes} fn f(x:read Bytes)->P{val temp=\"X\" return P(temp)}",
            "local_escape",
        ),
        ("fn f(x:read Bytes)->U64 from x{return 0}", "source"),
        (
            "fn f(x:read Bytes,y:read Bytes)->view Bytes from x{if true{return x}return y}",
            "source",
        ),
        (
            "pub view struct P{a:Bytes} fn f(x:read Bytes)->P{return P(x,x)}",
            "arity",
        ),
        (
            "pub view struct P{a:Bytes} fn f(p:read P){val { a,a }=p}",
            "duplicate",
        ),
    ] {
        assert_eq!(
            check(&format!("module test {src}")).error.unwrap().code,
            code,
            "{src}"
        );
    }
}

#[test]
fn inferred_sources_follow_forward_calls_and_unions() {
    let src="module test
        pub fn start()->U64{val x=\"ab\" val y=\"cd\" val v=first(x,y) release(take x) return byte(v,0)}
        fn first(x:read Bytes,y:read Bytes)->view Bytes{return next(y,x)}
        fn next(a:read Bytes,b:read Bytes)->view Bytes{return slice(a,0,1)}";
    let m = check(src).hir.unwrap();
    assert_eq!(
        m.functions[1].sources,
        vec![vec![Source { param: 1, field: 0 }]]
    );
    let both = src.replace("return slice(a,0,1)", "if true{return a}return b");
    assert_eq!(check(&both).error.unwrap().code, "conflict");
    let repeated = src.replace("first(x,y)", "first(y,y)");
    assert!(check(&repeated).hir.is_some());
}

#[test]
fn writes_and_loans_check_every_possible_root() {
    let src="module test
        pub fn choose(a:read Bytes,b:read Bytes)->view Bytes from a | b{return a}
        fn join(v:read Bytes,w:edit Bytes){}
        pub fn start()->U64{var x=\"abc\" var y=\"xyz\" val v=choose(x,y) val w=slice(v,0,1) ACTION return byte(w,0)}";
    for action in [
        "setByte(edit y,0,9)",
        "release(take y)",
        "join(w,edit y)",
        "setByte(edit y,0,byte(w,0))",
    ] {
        assert_eq!(
            check(&src.replace("ACTION", action)).error.unwrap().code,
            "conflict",
            "{action}"
        );
    }
    let accepted = src.replace(
        "ACTION return byte(w,0)",
        "val n=byte(w,0) setByte(edit y,0,9) return n",
    );
    assert!(check(&accepted).hir.is_some());
}

#[test]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn native_projection_bounds_and_forwarding() {
    let tmp = tempfile::tempdir().unwrap();
    let out = tmp.path().join("run");
    let run = |s: &str, r: &str, c: &str, exit: i32| {
        let report = program(s, r, c);
        assert!(report.hir.is_some(), "{report:?}");
        let p = mir::lower(&report.hir.unwrap(), "reader.start").unwrap();
        native::build(&p, "records/reader.ten".as_ref(), &out).unwrap();
        let o = std::process::Command::new(&out).output().unwrap();
        assert_eq!(o.status.code(), Some(exit), "{o:?}");
    };
    let relay =
        format!("{RELAY}pub fn select(p:read Frame)->view Bytes from p.body{{return p.body}}");
    let reader = READER
        .replace(
            "release(take prefix)",
            "val selected=relay.select(item) release(take prefix)",
        )
        .replace("byte(body, 1)", "byte(selected, 2)");
    run(STREAM, &relay, &reader, 109);
    run(
        STREAM,
        RELAY,
        &READER.replace("byte(body, 1)", "byte(item.body, 3)"),
        72,
    );
    let conditional = STREAM.replace("return Frame", "if true {return Frame(x,y)} return Frame");
    run(&conditional, RELAY, READER, 114);
    let slice = READER.replace("val { body } = item", "val body=slice(item.body,1,3)");
    run(STREAM, RELAY, &slice, 109);
}

#[test]
fn joint_borrow_protects_secondary_roots_and_rejects_recursion() {
    let src = "module demo
        pub view struct Row{a:Bytes,b:Bytes}
        fn make(x:read Bytes,y:read Bytes)->Row{return Row(x,y)}
        fn useBoth(p:read Row,z:edit Bytes){}
        fn run(){var x=\"a\" var y=\"b\" val r=make(x,y) useBoth(r,edit y)}";
    assert_eq!(check(src).error.unwrap().code, "conflict");
    let recursive = "module demo fn f(x:read Bytes,y:read Bytes)->view Bytes{return g(x,y)} fn g(x:read Bytes,y:read Bytes)->view Bytes{return f(x,y)}";
    assert_eq!(check(recursive).error.unwrap().code, "profile");
}

#[test]
fn migration_keeps_comments_and_foreign_record_identity() {
    let legacy = RELAY.replace("-> Frame", "-> // keep view note\n view Frame");
    let r = program(STREAM, &legacy, READER);
    assert!(r.hir.is_some(), "{r:?}");
    assert_eq!(r.warnings.len(), 1);
    let w = &r.warnings[0];
    assert_eq!(w.function, "relay.forward");
    let mut fixed = legacy;
    fixed.replace_range(w.span.clone(), &w.replacement);
    assert!(fixed.contains("// keep view note"));
    let r = program(STREAM, &fixed, READER);
    assert!(r.hir.is_some() && r.warnings.is_empty());
}
