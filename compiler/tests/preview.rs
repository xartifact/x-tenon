use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

const READER: &str = include_str!("../integration/tenon/reader.ten");
const STREAM: &str = include_str!("../integration/tenon/stream.ten");
const SCALE: &str = include_str!("../integration/tenon/scale.ten");
const NAMES: [&str; 3] = ["reader.ten", "stream.ten", "scale.ten"];

fn invoke(cwd: &Path, args: &[&str]) -> (i32, Value) {
    let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .current_dir(cwd)
        .env_clear()
        .env("PATH", "")
        .args(args)
        .output()
        .unwrap();
    assert!(output.stderr.is_empty(), "{output:?}");
    (
        output.status.code().unwrap(),
        serde_json::from_slice(&output.stdout).unwrap(),
    )
}

fn write(dir: &Path, entries: &[(&str, &str)]) {
    for (name, text) in entries {
        fs::write(dir.join(name), text).unwrap();
    }
}

fn write_change(dir: &Path, value: &Value) -> PathBuf {
    let path = dir.join("change.json");
    fs::write(&path, serde_json::to_vec(value).unwrap()).unwrap();
    path
}

fn preview(dir: &Path, files: &[&str], change: &Path, format: bool) -> (i32, Value) {
    let mut args = vec!["preview"];
    args.extend(files);
    args.push("--change");
    args.push(change.to_str().unwrap());
    if format {
        args.extend(["--format", "json"]);
    }
    invoke(dir, &args)
}

fn check(dir: &Path, files: &[&str]) -> (i32, Value) {
    let output = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .current_dir(dir)
        .env_clear()
        .env("PATH", "")
        .arg("check")
        .args(files)
        .args(["--format", "json"])
        .output()
        .unwrap();
    assert!(output.stderr.is_empty(), "{output:?}");
    (
        output.status.code().unwrap(),
        serde_json::from_slice(&output.stdout).unwrap(),
    )
}

fn assert_same_impact(preview: &Value, check: &Value) {
    let impacts = preview["impacts"].as_array().unwrap();
    assert_eq!(impacts.len(), 1, "{preview}");
    let impact = &impacts[0];
    let error = &check["error"];
    for key in ["code", "message", "line", "column", "span", "related"] {
        assert_eq!(impact[key], error[key], "{key}: {preview} vs {check}");
    }
    assert_eq!(impact["file"], check["file"], "{preview} vs {check}");
}

fn bytes(dir: &Path, names: &[&str]) -> Vec<Vec<u8>> {
    names
        .iter()
        .map(|name| fs::read(dir.join(name)).unwrap())
        .collect()
}

#[test]
fn widen_origin_matches_copy_check() {
    let original = tempfile::tempdir().unwrap();
    write(
        original.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let before = bytes(original.path(), &NAMES);
    let change = write_change(
        original.path(),
        &json!({
            "kind":"widen_origin",
            "module":"stream",
            "function":"decode",
            "field":"body",
            "sources":"x | y"
        }),
    );
    let (code, r) = preview(original.path(), &NAMES, &change, true);
    assert_eq!(code, 1, "{r}");
    assert_eq!(r["status"], "invalid");
    assert_eq!(r["change"]["kind"], "widen_origin");
    assert_ne!(r["candidate"], r["snapshot"]);
    assert_eq!(before, bytes(original.path(), &NAMES));

    let copy = tempfile::tempdir().unwrap();
    let widened = STREAM.replace("body: y", "body: x | y");
    write(
        copy.path(),
        &[(NAMES[0], READER), (NAMES[1], &widened), (NAMES[2], SCALE)],
    );
    let (copy_code, copy_check) = check(copy.path(), &NAMES);
    assert_eq!(copy_code, code);
    assert_eq!(r["status"], copy_check["status"]);
    assert_same_impact(&r, &copy_check);
    assert_eq!(r["candidate"], copy_check["snapshot"]);

    let original_check = check(original.path(), &NAMES);
    assert_eq!(original_check.0, 0);
    assert_eq!(r["snapshot"], original_check.1["snapshot"]);

    let impact = &r["impacts"][0];
    assert_eq!(impact["code"], "conflict");
    let reader = fs::read_to_string(copy.path().join(NAMES[0])).unwrap();
    let span = &copy_check["error"]["span"];
    let related = &copy_check["error"]["related"];
    let text = |range: &Value| {
        &reader[range["start"].as_u64().unwrap() as usize..range["end"].as_u64().unwrap() as usize]
    };
    assert_eq!(text(span), "prefix");
    assert_eq!(text(related), "body");
}

#[test]
fn add_variant_is_exhaustive_against_copy_check() {
    let reader = READER.replace(
        "return 91",
        "match e { Malformed => { return 91 } Offline => { return 92 } }",
    );
    let original = tempfile::tempdir().unwrap();
    write(
        original.path(),
        &[(NAMES[0], &reader), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let before = bytes(original.path(), &NAMES);
    let change = write_change(
        original.path(),
        &json!({
            "kind":"add_variant",
            "module":"stream",
            "enum":"Fault",
            "variant":"Timeout"
        }),
    );
    let (code, r) = preview(original.path(), &NAMES, &change, true);
    assert_eq!(code, 1, "{r}");
    assert_eq!(r["status"], "invalid");
    assert_eq!(before, bytes(original.path(), &NAMES));

    let copy = tempfile::tempdir().unwrap();
    let evolved = STREAM.replace("Offline", "Offline, Timeout");
    write(
        copy.path(),
        &[(NAMES[0], &reader), (NAMES[1], &evolved), (NAMES[2], SCALE)],
    );
    let (copy_code, copy_check) = check(copy.path(), &NAMES);
    assert_eq!(copy_code, code);
    assert_eq!(r["status"], copy_check["status"]);
    assert_same_impact(&r, &copy_check);
    let impact = &r["impacts"][0];
    assert_eq!(impact["code"], "exhaustive");
    assert!(impact["message"].as_str().unwrap().contains("Timeout"));
}

#[test]
fn param_mode_is_not_ok_and_matches_copy_check() {
    let lib = "module lib\npub fn consume(data: read Bytes) -> U64 { return byte(data, 0) }\n";
    let app = "module app\nimport lib\npub fn start() -> U64 {\n  val data = \"frame\"\n  val n = lib.consume(data)\n  val m = byte(data, 1)\n  return n + m\n}\n";
    let original = tempfile::tempdir().unwrap();
    write(original.path(), &[("lib.ten", lib), ("app.ten", app)]);
    let before = bytes(original.path(), &["lib.ten", "app.ten"]);
    let change = write_change(
        original.path(),
        &json!({
            "kind":"param_mode",
            "module":"lib",
            "function":"consume",
            "name":"data",
            "from":"read",
            "to":"take"
        }),
    );
    let (code, r) = preview(original.path(), &["lib.ten", "app.ten"], &change, true);
    assert_ne!(r["status"], "ok", "{r}");
    assert_eq!(code, 1, "{r}");
    assert_eq!(before, bytes(original.path(), &["lib.ten", "app.ten"]));

    let copy = tempfile::tempdir().unwrap();
    let taken = lib.replace("data: read Bytes", "data: take Bytes");
    write(copy.path(), &[("lib.ten", &taken), ("app.ten", app)]);
    let (copy_code, copy_check) = check(copy.path(), &["lib.ten", "app.ten"]);
    assert_eq!(copy_code, code);
    assert_eq!(r["status"], copy_check["status"]);
    assert_same_impact(&r, &copy_check);
}

#[test]
fn unsupported_change_is_unknown() {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let change = write_change(dir.path(), &json!({"kind":"rename"}));
    let (code, r) = preview(dir.path(), &NAMES, &change, true);
    assert_eq!(code, 2);
    assert_eq!(r["status"], "unknown");
    assert_eq!(r["reason"], "unsupported_change");
    assert!(r.get("impacts").is_none());
    assert!(r.get("candidate").is_none());
    assert_eq!(r["change"], json!({"kind":"rename"}));
    let (plain_code, plain) = preview(dir.path(), &NAMES, &change, false);
    assert_eq!((plain_code, plain), (code, r));
}

#[test]
fn widen_origin_without_from_is_missing_declaration() {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let change = write_change(
        dir.path(),
        &json!({
            "kind":"widen_origin",
            "module":"scale",
            "function":"encode",
            "field":"body",
            "sources":"x | y"
        }),
    );
    let (code, r) = preview(dir.path(), &NAMES, &change, true);
    assert_eq!(code, 2);
    assert_eq!(r["status"], "unknown");
    assert_eq!(r["reason"], "missing_declaration");
    assert!(r.get("impacts").is_none());
    assert!(r.get("candidate").is_none());
}

#[test]
fn file_order_does_not_change_preview_json() {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let change = write_change(
        dir.path(),
        &json!({
            "kind":"widen_origin",
            "module":"stream",
            "function":"decode",
            "field":"body",
            "sources":"x | y"
        }),
    );
    let mut baseline = None;
    for order in [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
    ] {
        let names: Vec<_> = order.iter().map(|&i| NAMES[i]).collect();
        let (code, r) = preview(dir.path(), &names, &change, true);
        assert_eq!(code, 1, "{order:?} {r}");
        match &baseline {
            None => baseline = Some(r),
            Some(first) => assert_eq!(&r, first, "{order:?}"),
        }
    }
}
