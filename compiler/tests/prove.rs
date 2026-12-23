use serde_json::Value;
use std::{fs, path::Path, process::Command};

fn invoke(cmd: &str, args: &[&str]) -> (i32, Value) {
    let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .env_clear()
        .env("PATH", "")
        .arg(cmd)
        .args(args)
        .output()
        .unwrap();
    assert!(output.stderr.is_empty(), "{output:?}");
    (
        output.status.code().unwrap(),
        serde_json::from_slice(&output.stdout).unwrap(),
    )
}

fn run(dir: &Path, cmd: &str, source: &str, format: bool) -> (i32, Value) {
    let path = dir.join("main.ten");
    fs::write(&path, source).unwrap();
    let path = path.to_str().unwrap();
    let (code, value) = if format {
        invoke(cmd, &[path, "--format", "json"])
    } else {
        invoke(cmd, &[path])
    };
    assert_eq!(fs::read_to_string(path).unwrap(), source);
    (code, value)
}

fn program(body: &str) -> String {
    format!("module m\npub fn f() -> U64 {{\n{body}\n}}\n")
}

fn site(report: &Value, index: usize) -> &Value {
    &report["sites"][index]
}

#[test]
fn constant_in_range_is_verified() {
    let dir = tempfile::tempdir().unwrap();
    let source = program("  val data = \"frame\"\n  return byte(data, 1)");
    let (check_code, check) = run(dir.path(), "check", &source, true);
    assert_eq!(check_code, 0, "{check}");
    let (code, r) = run(dir.path(), "prove", &source, true);
    assert_eq!(code, 0, "{r}");
    assert_eq!(r["status"], "verified");
    assert_eq!(r["rule"], "byte_index");
    assert_eq!(r["snapshot"], check["snapshot"]);
    assert!(r.get("reason").is_none());
    let s = r["sites"].as_array().unwrap();
    assert_eq!(s.len(), 1);
    assert_eq!(s[0]["file"], dir.path().join("main.ten").to_str().unwrap());
    assert_eq!(s[0]["function"], "f");
    assert_eq!(s[0]["verdict"], "verified");
    assert_eq!(s[0]["reason"], "constant_in_range");
    let span = &s[0]["span"];
    let text =
        &source[span["start"].as_u64().unwrap() as usize..span["end"].as_u64().unwrap() as usize];
    assert_eq!(text, "data");
}

#[test]
fn constant_out_of_range_is_counterexample_but_check_accepts() {
    let dir = tempfile::tempdir().unwrap();
    let source = program("  val data = \"frame\"\n  return byte(data, 5)");
    let (check_code, check) = run(dir.path(), "check", &source, true);
    assert_eq!(check_code, 0, "{check}");
    assert_eq!(check["status"], "ok");
    let (code, r) = run(dir.path(), "prove", &source, true);
    assert_eq!(code, 1, "{r}");
    assert_eq!(r["status"], "counterexample");
    assert_eq!(r["snapshot"], check["snapshot"]);
    assert_eq!(site(&r, 0)["verdict"], "counterexample");
    assert_eq!(site(&r, 0)["reason"], "constant_out_of_range");
}

#[test]
fn non_constant_index_is_unknown() {
    let dir = tempfile::tempdir().unwrap();
    let source = "module m\npub fn pick(i: U64) -> U64 {\n  val data = \"frame\"\n  return byte(data, i)\n}\n";
    let (code, r) = run(dir.path(), "prove", source, true);
    assert_eq!(code, 2, "{r}");
    assert_eq!(r["status"], "unknown");
    assert_ne!(r["status"], "verified");
    assert_eq!(r["reason"], "not_constant");
    assert_eq!(site(&r, 0)["verdict"], "unknown");
    assert_eq!(site(&r, 0)["reason"], "not_constant");
}

#[test]
fn parameter_base_has_unknown_length() {
    let dir = tempfile::tempdir().unwrap();
    let source = "module m\npub fn first(data: read Bytes) -> U64 {\n  return byte(data, 1)\n}\n";
    let (code, r) = run(dir.path(), "prove", source, true);
    assert_eq!(code, 2, "{r}");
    assert_eq!(r["status"], "unknown");
    assert_eq!(r["reason"], "unknown_length");
    assert_eq!(site(&r, 0)["verdict"], "unknown");
    assert_eq!(site(&r, 0)["reason"], "unknown_length");
}

#[test]
fn no_byte_sites_is_unknown() {
    let dir = tempfile::tempdir().unwrap();
    let source = program("  return 7");
    let (check_code, _) = run(dir.path(), "check", &source, true);
    assert_eq!(check_code, 0);
    let (code, r) = run(dir.path(), "prove", &source, true);
    assert_eq!(code, 2, "{r}");
    assert_eq!(r["status"], "unknown");
    assert_eq!(r["reason"], "no_sites");
    assert_eq!(r["sites"], serde_json::json!([]));
}

#[test]
fn syntax_error_matches_check_without_sites() {
    let dir = tempfile::tempdir().unwrap();
    let source = "module m\npub fn f() -> U64 { return ";
    let (check_code, check) = run(dir.path(), "check", source, true);
    assert_eq!(check_code, 1);
    let (code, r) = run(dir.path(), "prove", source, true);
    assert_eq!(code, check_code);
    assert_eq!(r["status"], "invalid");
    assert_eq!(r["snapshot"], check["snapshot"]);
    assert_eq!(r["error"], check["error"]);
    assert!(r.get("sites").is_none());
    assert_ne!(r["status"], "verified");
}

#[test]
fn counterexample_wins_over_unknown() {
    let dir = tempfile::tempdir().unwrap();
    let source = "module m\npub fn both(data: read Bytes) -> U64 {\n  val lit = \"ab\"\n  return byte(lit, 2) + byte(data, 0)\n}\n";
    let (code, r) = run(dir.path(), "prove", source, true);
    assert_eq!(code, 1, "{r}");
    assert_eq!(r["status"], "counterexample");
    let verdicts: Vec<_> = r["sites"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["verdict"].as_str().unwrap())
        .collect();
    assert_eq!(verdicts, ["counterexample", "unknown"]);
}

#[test]
fn snapshot_matches_check_and_output_is_stable() {
    let dir = tempfile::tempdir().unwrap();
    let source = program("  val data = \"frame\"\n  return byte(data, 1)");
    let (_, check) = run(dir.path(), "check", &source, true);
    let (_, compact) = run(dir.path(), "prove", &source, true);
    assert_eq!(compact["snapshot"], check["snapshot"]);
    let (_, plain) = run(dir.path(), "prove", &source, false);
    assert_eq!(plain, compact);
}
