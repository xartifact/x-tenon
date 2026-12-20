use tenon::{Snapshot, Status};
const DEMO: &str = include_str!("../flow/demo.tenon");
fn source(body: &str) -> String {
    format!("module flow pub fn start()->U64{{var x=\"AB\" val v=slice(x,0,1) {body}}}")
}
fn check(body: &str) -> tenon::Report {
    Snapshot::new("test".into(), source(body)).check()
}
#[test]
fn continuing_paths_must_agree_on_validity() {
    for (s, code) in [
        ("if true {release(take x)} return byte(x,0)", "moved"),
        (
            "if false {}else{release(take x)} return byte(v,0)",
            "conflict",
        ),
        ("if true {setByte(edit x,0,5)} return byte(v,0)", "conflict"),
        (
            "if false {return 0}else{setByte(edit x,0,5)} return byte(v,0)",
            "conflict",
        ),
        (
            "if true {val q=moveBytes(take x) release(take q)} return byte(v,0)",
            "conflict",
        ),
        ("if true {val n=4}return n", "unknown"),
        ("if true {val n=4}else{return n}return 1", "unknown"),
        ("if 1 {return 0}return 1", "type"),
        ("if false {return true}return 1", "type"),
        ("if true {return 0}", "missing_return"),
        ("if true {return 0}else{return 2} return 3", "unreachable"),
        ("if 1 < 2 < 3 {return 0} return 1", "grammar"),
        ("if true < false {return 0} return 1", "type"),
    ] {
        let r = check(s);
        assert_eq!(r.error.unwrap().code, code, "{s}");
        assert!(r.hir.is_none());
    }
    for s in [
        "if true {release(take x) return 1} return byte(v,0)",
        "if true {setByte(edit x,0,1) return 1} return byte(v,0)",
        "if true {setByte(edit x,1,1)} return byte(v,0)",
        "if true {val n=3}else{val n=4} return byte(v,0)",
        "if true {release(take x)}else{release(take x)} return 0",
        "if true {return 1}else{return 2}",
        "if true {}else{release(take x) return 1}return byte(v,0)",
    ] {
        let r = check(s);
        assert!(matches!(r.status, Status::Ok), "{s}: {r:?}")
    }
}
#[test]
fn exhaustive_continuation_matrix() {
    // In each arm: no change, release, overlapping edit, or disjoint edit.
    let ops = [
        "",
        "release(take x)",
        "setByte(edit x,0,8)",
        "setByte(edit x,1,9)",
    ];
    for (i, left) in ops.iter().enumerate() {
        for (j, right) in ops.iter().enumerate() {
            for (lt, rt) in [(false, false), (false, true), (true, false), (true, true)] {
                let arm =
                    |op: &str, ends| format!("{{{op} {}}}", if ends { "return 0" } else { "" });
                let tail = if lt && rt { "" } else { "return byte(v,0)" };
                let body = format!(
                    "if byte(x,0)==65 {}else{} {tail}",
                    arm(left, lt),
                    arm(right, rt)
                );
                let valid = (lt || !matches!(i, 1 | 2)) && (rt || !matches!(j, 1 | 2));
                let r = check(&body);
                assert_eq!(r.hir.is_some(), valid, "{body}: {r:?}");
                if valid {
                    tenon::mir::lower(&r.hir.unwrap(), "flow.start").unwrap();
                } else {
                    assert_eq!(r.error.unwrap().code, "conflict")
                }
            }
        }
    }
}
#[test]
fn trace_has_no_normal_build_cost() {
    let m = Snapshot::new("demo".into(), DEMO.into())
        .check()
        .hir
        .unwrap();
    let silent = tenon::native::llvm(&tenon::mir::lower(&m, "packet.start").unwrap());
    let trace =
        tenon::native::llvm(&tenon::mir::lower_with_trace(&m, "packet.start", true).unwrap());
    for key in ["@write(", "@event", "%live"] {
        assert!(trace.contains(key));
        assert!(!silent.contains(key))
    }
    assert_eq!(trace.matches(" = alloca i1").count(), 1);
}
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
#[test]
fn native_nested_control() {
    use std::{fs, process::Command};
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("test.tenon");
    let exe = tmp.path().join("test");
    let nested = r#"val y="a" val tag=byte(y,0)
 if tag < 99 {
   if tag==97 {release(take x)}else{val z=moveBytes(take y) return byte(z,0)}
 } else {setByte(edit x,1,7)}
 val tail="c" return byte(tail,0)"#;
    let choice = "if byte(x,0)!=65 {return 0-1}else{return byte(v,0)}";
    for (body, code, expected) in [
        (nested.to_owned(), 99, "take x\ndrop tail\ndrop y\n"),
        (
            nested.replace("\"a\"", "\"b\""),
            98,
            "move y\ndrop z\ndrop x\n",
        ),
        (
            nested.replace("\"a\"", "\"c\""),
            99,
            "drop tail\ndrop y\ndrop x\n",
        ),
        (choice.to_owned(), 65, "drop x\n"),
        (
            "if false {val bad=byte(x,3)}else{setByte(edit x,0,7)}return byte(x,0)".into(),
            7,
            "drop x\n",
        ),
        (
            "if true {release(take x)}else{release(take x)}return 0".into(),
            0,
            "take x\n",
        ),
        (
            "if false {return 0} return byte(x,2)".into(),
            72,
            "tenon: byte out of range\n",
        ),
        (
            "val b=1+2==3 if b {val t=\"abc\" val u=slice(t,0,1) return byte(u,0)} return 0".into(),
            97,
            "drop t\ndrop x\n",
        ),
    ] {
        let text = source(&body);
        fs::write(&path, &text).unwrap();
        let hir = check(&body).hir.unwrap();
        let program = tenon::mir::lower_with_trace(&hir, "flow.start", true).unwrap();
        tenon::native::build(&program, &path, &exe).unwrap();
        let r = Command::new(&exe).env_clear().output().unwrap();
        assert_eq!(r.status.code(), Some(code), "{body}");
        assert_eq!(String::from_utf8(r.stderr).unwrap(), expected, "{body}");
    }
}

#[test]
fn generated_drops_do_not_supply_literal_context() {
    assert!(matches!(
        check("if true {val unused=\"literal\"}return 0").status,
        Status::Unsupported
    ));
    assert!(
        check("if true {val moved=moveBytes(take x)} return 0")
            .hir
            .is_some()
    );
}

#[test]
fn bounded_nesting() {
    let body = format!(
        "{}return 0 {} return 1",
        "if true {".repeat(40),
        "}".repeat(40)
    );
    assert!(matches!(check(&body).status, Status::Unsupported));
}
