use serde_json::Value;
use std::{fs, process::Command};
fn invoke(args: &[&str], exit: i32) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .args(args)
        .env_clear()
        .env("PATH", "")
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(exit), "{output:?}");
    assert!(output.stderr.is_empty());
    serde_json::from_slice(&output.stdout).unwrap()
}
#[test]
fn no_backend_and_repeatable() {
    let path = "baseline/demo.tenon";
    let r = invoke(&["check", path], 0);
    assert_eq!(r, invoke(&["check", path, "--format", "json"], 0));
    assert_eq!(r["file"], path);
    assert_eq!(r["status"], "ok");
    assert_eq!(
        r["snapshot"],
        tenon::Snapshot::new(path.into(), fs::read_to_string(path).unwrap()).id()
    );
}
#[test]
fn input_failures() {
    for (args, code) in [
        (vec![], "usage"),
        (
            vec!["check", "baseline/demo.tenon", "--format", "xml"],
            "usage",
        ),
        (vec!["check", "baseline/missing.tenon"], "io"),
        (vec!["check", env!("CARGO_BIN_EXE_tenon")], "utf8"),
    ] {
        let r = invoke(&args, 3);
        assert_eq!(r["status"], "input_error");
        assert_eq!(r["error"]["code"], code);
        assert!(r["snapshot"].is_null());
    }
}
fn check(t: &str) -> Value {
    serde_json::to_value(tenon::Snapshot::new("demo".into(), t.into()).check()).unwrap()
}
#[test]
fn binds_references_and_folds_left() {
    let r = check("module a fn a()->U64{val x=10 return x-3+2} fn b()->Bool{val x=true return x}");
    let v = &r["hir"]["functions"][0]["values"];
    assert_eq!(v[2]["op"]["binding"], 1);
    assert_eq!(v[4]["op"]["kind"], "subtract");
    assert_eq!(v[6]["op"]["left"], 4);
    assert_eq!(r["hir"]["functions"][1]["result"], "Bool");
}
#[test]
fn scopes_and_duplicate_locations() {
    for (body, code) in [
        ("val x=x return x", "unknown"),
        ("val x=1 val x=2 return x", "duplicate"),
        ("return false", "type"),
        ("return 1+false", "type"),
        ("return 18446744073709551616", "range"),
        ("var x=2 return x", "profile"),
    ] {
        let r = check(&format!("module m fn f()->U64{{{body}}}"));
        assert_eq!(r["error"]["code"], code);
        assert!(r.get("hir").is_none());
    }
    let r = check("module a fn f()->U64{return 1} fn f()->U64{return 2}");
    assert_eq!(r["error"]["related"]["start"], 12);
}
