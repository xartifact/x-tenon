use tenon::{Snapshot, mir, native, prove::prove_files};

fn input(body: &str) -> Snapshot {
    Snapshot::new(
        "test.ten".into(),
        format!("module m pub fn start()->U64{{{body}}}"),
    )
}

#[test]
fn loop_diagnostics() {
    for (body, code) in [
        ("while 1 {return 2} return 0", "type"),
        ("var x=1 while true{x=false} return x", "type"),
        ("var x=true x=1 return 0", "type"),
        ("while false{val n=2}return n", "unknown"),
        ("val x=0 while false{x=x+1}return x", "immutable"),
        ("while true{missing=1}return 0", "unknown"),
        ("while true{return 1}", "missing_return"),
        (
            "val x=\"x\" while true{release(take x)}return 1",
            "loop_move",
        ),
        (
            "val x=\"x\" while true{if false{release(take x)}}return 1",
            "loop_move",
        ),
        (
            "val x=\"x\" while true{val y=moveBytes(take x) release(take y)}return 1",
            "loop_move",
        ),
        (
            "var x=\"x\" val v=slice(x,0,1) while true {val k=byte(v,0) setByte(edit x,0,0)}return 0",
            "profile",
        ),
        (
            "var i=0 val x=\"x\" while i<5{while true{release(take x)} i=i+1}return i",
            "loop_move",
        ),
    ] {
        let r = input(body).check();
        let e = r
            .error
            .as_ref()
            .unwrap_or_else(|| panic!("{body} accepted"));
        assert_eq!(e.code, code, "{body}: {r:?}");
        if code == "loop_move" {
            assert!(e.related.is_some())
        }
    }
}
#[test]
fn early_exit_does_not_reach_latch() {
    let r = input(
        "val x=\"x\" var i=0 while i<5 {if i==3 {release(take x) return i} i=i+1} return byte(x,0)",
    )
    .check();
    assert!(r.hir.is_some(), "{r:?}");
}
#[test]
fn a_mutable_index_does_not_inherit_its_initializer_proof() {
    let src = input("val x=\"a\" var i=0 while i<1 {i=i+1} return byte(x,i)");
    let result = serde_json::to_value(prove_files(&[src])).unwrap();
    assert_eq!(result["status"], "unknown", "{result}");
    assert_eq!(result["reason"], "not_constant");
}
#[test]
fn loop_storage_is_allocated_once() {
    let src = input("var i=0 while i<5 {var a=\"x\" var b=i setByte(edit a,0,b) i=i+1} return i");
    let report = src.check();
    let module = report.hir.as_ref().expect("valid loop");
    let program = mir::lower(module, "m.start").unwrap();
    let ir = native::llvm(&program);
    let (entry, body) = ir.split_once("bb0:").unwrap();
    assert_eq!(entry.matches("alloca").count(), 3);
    assert!(!body.contains("alloca"));
    assert!(!ir.contains("@malloc"));
    assert!(
        program
            .blocks()
            .iter()
            .enumerate()
            .any(|(i, b)| matches!(b,mir::Terminator::Repeat(h) if *h<i))
    );
}

#[test]
fn loop_edits_require_no_view_at_the_header() {
    let prefix = r#"module m
        pub view struct Pair { first: Bytes, other: Bytes }
        fn put(buf: edit Bytes) { setByte(edit buf,0,1) }
        pub fn start()->U64 { var a="ab" var b="cd" var i=0 "#;
    for (body, expected) in [
        (
            "val v=slice(b,0,1) while i<2 {put(edit a) i=i+1} return byte(v,0)",
            None,
        ),
        (
            "while i<2 {val v=slice(a,0,1) val n=byte(v,0) setByte(edit a,i,n) i=i+1} return byte(a,1)",
            None,
        ),
        (
            "while i<2 {val v=slice(a,0,1) put(edit a) i=byte(v,0)} return 0",
            Some("conflict"),
        ),
        (
            "val v=slice(a,0,1) while i<2 {if i==1 {put(edit a)} i=i+1} return byte(v,0)",
            Some("profile"),
        ),
        (
            "val p=Pair(b,a) while i<2 {put(edit a) i=i+1} return byte(p.other,0)",
            Some("profile"),
        ),
        (
            "val v=slice(a,0,1) while i<2 {while i<1 {put(edit a) i=i+1} i=i+1} return byte(v,0)",
            Some("profile"),
        ),
    ] {
        let src = Snapshot::new("m".into(), format!("{prefix}val used=byte(b,0) {body} }}"));
        let r = src.check();
        assert_eq!(
            r.error.as_ref().map(|d| d.code),
            expected,
            "{body} {:?}",
            r.error
        );
    }
}
