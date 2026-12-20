use tenon::{Snapshot, Status, hir::Op};
const DEMO: &str = include_str!("../edit/demo.tenon");
fn source(body: &str) -> String {
    format!("module a pub fn f()->U64{{var x=\"abcdefgh\" {body}}}")
}
fn check(text: &str) -> tenon::Report {
    Snapshot::new("t".into(), text.into()).check()
}

#[test]
fn static_subranges_match_byte_sets() {
    let mut count = 0;
    for start in 0..=8 {
        for end in start..=8 {
            for i in 0..8 {
                for alias in [false, true] {
                    let extra = if alias { "val sub=v" } else { "" };
                    let name = if alias { "sub" } else { "v" };
                    let src = source(&format!(
                        "val all=slice(x,0,8) val v=slice(all,{start},{end}) {extra} setByte(edit x,{i},1) val later=slice({name},0,0) return 0"
                    ));
                    let result = check(&src);
                    if (start..end).any(|b| b == i) {
                        let d = result.error.unwrap();
                        assert_eq!(d.code, "conflict", "{src}");
                        assert_eq!(&src[d.span], "x");
                        assert_eq!(&src[d.related.unwrap()], name);
                    } else {
                        assert!(matches!(result.status, Status::Ok), "{src} {result:?}")
                    }
                    count += 1;
                }
            }
        }
    }
    assert_eq!(count, 720);
}

#[test]
fn overlapping_later_arguments_and_unknown_offsets() {
    for (body, code) in [
        ("setByte(edit x,0,byte(x,1)) return 0", "conflict"),
        (
            "val y=slice(x,0,2) setByte(edit x,1,byte(read y,0)) return 0",
            "conflict",
        ),
        (
            "val p=byte(x,0)-97 val y=slice(x,1,2) setByte(edit x,p,0) return byte(y,0)",
            "conflict",
        ),
        (
            "val p=byte(x,0)-97 val y=slice(x,p,2) setByte(edit x,3,0) return byte(y,0)",
            "conflict",
        ),
        (
            "val y=slice(x,1,2) setByte(edit y,0,5) return 0",
            "immutable",
        ),
        ("setByte(x,1,2) return 0", "grammar"),
        ("val y=moveBytes(x) return 0", "grammar"),
        ("val y=moveBytes(take x) return byte(x,0)", "moved"),
        ("val y=moveBytes(take x) release(take x) return 0", "moved"),
        (
            "val v=slice(x,1,2) val y=moveBytes(take v) return 0",
            "ownership",
        ),
        (
            "val v=slice(x,0,0) val y=moveBytes(take x) val w=slice(v,0,0) return 0",
            "conflict",
        ),
        (
            "val y=moveBytes(take x) setByte(edit y,0,1) return 0",
            "immutable",
        ),
        (
            "val y=slice(x,1,4) val z=y setByte(edit x,2,66) return byte(z,0)",
            "conflict",
        ),
        (
            "val y=slice(x,1,4) val z=slice(y,1,2) setByte(edit x,2,66) return byte(z,0)",
            "conflict",
        ),
        ("val flag=true setByte(edit x,0,flag) return 0", "type"),
    ] {
        let s = source(body);
        let r = check(&s);
        assert_eq!(r.error.unwrap().code, code, "{s}");
        assert!(r.hir.is_none());
    }
    assert_eq!(
        check(&DEMO.replace("var data", "val data"))
            .error
            .unwrap()
            .code,
        "immutable"
    );
}

#[test]
fn ownership_changes_without_payload_copy() {
    let hir = check(DEMO).hir.unwrap();
    let f = &hir.functions[0];
    let moves = f
        .values
        .iter()
        .filter(|v| matches!(v.op, Op::Move { .. }))
        .count();
    let drops = f
        .values
        .iter()
        .filter(|v| matches!(v.op, Op::Release { .. }))
        .count();
    assert_eq!((moves, drops), (1, 1));
    let p = tenon::mir::lower(&hir, "packet.start").unwrap();
    assert_eq!(p.data(), ["榫ABC"]);
    let ir = tenon::native::llvm(&p);
    assert_eq!(ir.matches(" = alloca ").count(), 1);
    assert!(!ir.contains("private global"));
    assert_eq!(ir.matches("store i8 ").count(), 2);
    for op in ["malloc", "memcpy", "memmove"] {
        assert!(!ir.contains(op))
    }
    let m = check(&source(
        "var y=moveBytes(take x) var z=moveBytes(take y) setByte(edit z,0,7) return byte(z,0)",
    ))
    .hir
    .unwrap();
    let v = &m.functions[0].values;
    assert_eq!(
        v.iter()
            .filter(|v| matches!(v.op, Op::Release { implicit: true, .. }))
            .count(),
        1
    );
    assert!(matches!(v.last().unwrap().op, Op::Release { root: 5, .. }));
}

#[test]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn native_writes_are_bounded_and_isolated() {
    use std::{fs, process::Command};
    let temp = tempfile::tempdir().unwrap();
    let file = temp.path().join("test.tenon");
    let out = temp.path().join("demo");
    for (body, exit, diag) in [
        (
            r#"release(take x) var z="" setByte(edit z,0,1) return 0"#,
            72,
            "tenon: byte out of range",
        ),
        (
            r#"release(take x) var z="01234567890123456789012345678901234567890123456789012345678901234" setByte(edit z,64,82) return byte(z,64)"#,
            82,
            "",
        ),
        (
            "val y=\"abcdefgh\" setByte(edit x,1,255) return byte(y,1)",
            98,
            "",
        ),
        (
            "val p=byte(x,0)-97 setByte(edit x,p,255) return byte(x,p)",
            255,
            "",
        ),
        (
            "val y=slice(x,1,2) val n=byte(y,0) setByte(edit x,1,n) return byte(x,1)",
            98,
            "",
        ),
        (
            "setByte(edit x,8,9) return 0",
            72,
            "tenon: byte out of range",
        ),
        (
            "setByte(edit x,0,256) return 0",
            73,
            "tenon: byte value out of range",
        ),
        (
            "setByte(edit x,0,18446744073709551615) return 0",
            73,
            "tenon: byte value out of range",
        ),
        (
            "var y=moveBytes(take x) setByte(edit y,0,76) return byte(y,0)",
            76,
            "",
        ),
        (
            "val y=slice(x,2,4) setByte(edit x,0,byte(y,0)) return byte(x,0)",
            99,
            "",
        ),
    ] {
        let s = source(body);
        fs::write(&file, &s).unwrap();
        let p = tenon::mir::lower(&check(&s).hir.unwrap(), "a.f").unwrap();
        tenon::native::build(&p, &file, &out).unwrap();
        let r = Command::new(&out).env_clear().output().unwrap();
        assert_eq!(r.status.code(), Some(exit), "{s}");
        assert_eq!(String::from_utf8(r.stderr).unwrap().trim(), diag);
    }
}

#[test]
fn writable_storage_has_a_bounded_stack_budget() {
    for len in [0, 1, 64, 65, 128] {
        let src = format!(
            "module a pub fn f()->U64{{var x=\"{}\" setByte(edit x,0,7) return 0}}",
            "x".repeat(len)
        );
        let module = check(&src).hir.unwrap();
        let ir = tenon::native::llvm(&tenon::mir::lower(&module, "a.f").unwrap());
        assert_eq!(ir.contains(" = alloca "), len <= 64);
        assert_eq!(ir.contains("private global"), len > 64);
    }
    let mut s = String::from("module a pub fn f()->U64{");
    for i in 0..65 {
        s.push_str(&format!(
            "var x{i}=\"{}\" setByte(edit x{i},0,7) ",
            "a".repeat(64)
        ));
    }
    s.push_str("return 0}");
    let module = check(&s).hir.unwrap();
    let ir = tenon::native::llvm(&tenon::mir::lower(&module, "a.f").unwrap());
    assert_eq!(ir.matches(" = alloca ").count(), 64);
    assert_eq!(ir.matches("private global").count(), 1);
}
