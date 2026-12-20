use tenon::{Snapshot, Status};
const SAMPLE: &str = include_str!("../result/demo.tenon");
fn check(src: &str) -> tenon::Report {
    Snapshot::new("file".into(), src.into()).check()
}
#[test]
fn wrong_envelopes_and_mismatched_error_identity() {
    for (from, to, code) in [
        ("Issue.Bad", "Issue.Unknown", "variant"),
        ("Bad, Offline", "Bad, Bad", "duplicate"),
        ("Result<U64, Issue>", "Result<U64, Absent>", "unknown"),
        ("lookup()?", "lookup()", "type"),
        ("return ok(n)", "return n", "type"),
        ("return ok(n)", "return ok(none)", "type"),
        ("ok(some(byte(input, 1)))", "ok(byte(input, 1))", "type"),
        ("item ?: byte(backup, 0)", "item ?: true", "type"),
        ("lookup()?", "some(1)?", "propagation"),
        ("Result<U64, Issue>", "U64", "propagation"),
        (
            "pub fn start() -> Result<U64, Issue>",
            "pub enum Other { Bad } pub fn start() -> Result<U64, Other>",
            "propagation",
        ),
        ("release(take header)", "release(take backup)", "moved"),
        ("val item = lookup()?", "val item = missing()?", "unknown"),
    ] {
        let s = SAMPLE.replace(from, to);
        let r = check(&s);
        assert_eq!(r.error.unwrap().code, code, "{s}");
        assert!(r.hir.is_none());
    }
}
#[test]
fn acyclic_calls_and_tagged_returns() {
    let r = check(SAMPLE);
    let m = r.hir.unwrap();
    let p = tenon::mir::lower(&m, "packet.start").unwrap();
    assert_eq!(p.errors(), ["packet.Issue.Bad", "packet.Issue.Offline"]);
    let ir = tenon::native::llvm(&p);
    assert_eq!(ir.matches("call {i64,i64} @fn").count(), 1);
    for forbidden in ["@malloc", "@memcpy", "@memmove", "@write("] {
        assert!(!ir.contains(forbidden))
    }
    let recursive = "module a fn x()->U64?{return y()} fn y()->U64?{return x()}";
    assert!(matches!(check(recursive).status, Status::Unsupported));
}
#[test]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn native_tag_payload_and_lazy_control() {
    use std::{fs, process::Command};
    let tmp = tempfile::tempdir().unwrap();
    let file = tmp.path().join("p.tenon");
    let out = tmp.path().join("test");
    let run = |src: &str, code: i32, stderr: &str| {
        fs::write(&file, src).unwrap();
        let r = check(src);
        assert!(r.hir.is_some(), "{src} {r:?}");
        let program = tenon::mir::lower_with_trace(&r.hir.unwrap(), "packet.start", true).unwrap();
        tenon::native::build(&program, &file, &out).unwrap();
        let p = Command::new(&out).env_clear().output().unwrap();
        assert_eq!(p.status.code(), Some(code), "{src}");
        assert_eq!(String::from_utf8(p.stderr).unwrap(), stderr, "{src}");
    };
    let ok = "drop input\ntake header\ntake backup\n";
    let poison = SAMPLE.replace("byte(backup, 0)", "byte(backup, 99)");
    run(&poison, 66, ok);
    run(
        &poison.replace("ABC", "ZBC"),
        72,
        "drop input\ntake header\ntenon: byte out of range\n",
    );
    run(
        &poison
            .replace("ABC", "@BC")
            .replace("Issue.Bad", "Issue.Offline"),
        74,
        "drop input\ndrop backup\ndrop header\ntenon: err packet.Issue.Offline\n",
    );
    for (value, code) in [("0", 0), ("74", 74), ("255", 255)] {
        run(&SAMPLE.replace("byte(input, 1)", value), code, ok);
    }
    run(
        &SAMPLE.replace("byte(input, 1)", "18446744073709551615"),
        71,
        "drop input\ntake header\ntake backup\ntenon: exit out of range: 18446744073709551615\n",
    );
    run(
        "module packet pub fn start()->U64{val n=readIt() return n ?: none ?: 9} fn readIt()->Option<U64>{return none}",
        9,
        "",
    );
    let chain = "module packet pub enum E{A,B} pub fn start()->Result<U64,E>{val x=\"xy\" val n=mid()? release(take x) return ok(n)} fn mid()->Result<U64,E>{val y=\"y\" val z=leaf()? release(take y) return ok(z)} fn leaf()->Result<U64,E>{return err(E.B)}";
    run(chain, 74, "drop y\ndrop x\ntenon: err packet.E.B\n");
    run(&chain.replace("err(E.B)", "ok(10)"), 10, "take y\ntake x\n");
    run(
        "module packet pub enum E{A} fn lookup()->U64?{var t=\"a\" val n=byte(t,0) setByte(edit t,0,1) return some(n)} pub fn start()->U64{val a=lookup() ?: 0 val b=lookup() ?: 0 return a+b}",
        194,
        "drop t\ndrop t\n",
    );
}

#[test]
fn no_release_of_missing_resources_on_error_edge() {
    let text = "module p pub enum Fault{Down} fn fetch()->Result<U64,Fault>{return err(Fault.Down)} pub fn start()->Result<U64,Fault>{val first=\"a\" val old=\"b\" release(take old) val n=fetch()? val late=\"c\" release(take late) release(take first) return ok(n)}";
    let hir = check(text).hir.unwrap();
    let p = tenon::mir::lower_with_trace(&hir, "p.start", true).unwrap();
    assert_eq!(
        p.events().iter().map(|e| e.text.trim()).collect::<Vec<_>>(),
        ["take old", "drop first", "take late", "take first"]
    );
}

#[test]
fn helper_storage_is_checked_and_error_context_is_nominal() {
    let text = format!(
        "module p fn next()->U64?{{var x=\"{}\" setByte(edit x,1,2) return some(byte(x,1))}} pub fn start()->U64{{return next() ?: 0}}",
        "a".repeat(4097)
    );
    let hir = check(&text).hir.unwrap();
    assert_eq!(
        tenon::mir::lower(&hir, "p.start").unwrap_err(),
        "helper_storage"
    );
    let s = SAMPLE.replace(
        "return ok(some(byte(input, 1)))",
        "return ok(byte(input, 1))",
    );
    let d = check(&s).error.unwrap();
    assert_eq!(&s[d.span], "input");
    assert!(d.message.contains("expected U64?") && d.message.contains("some(value)"));
}
