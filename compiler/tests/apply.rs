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

fn write_json(dir: &Path, name: &str, value: &Value) -> PathBuf {
    let path = dir.join(name);
    fs::write(&path, serde_json::to_vec(value).unwrap()).unwrap();
    path
}

fn preview(dir: &Path, files: &[&str], change: &Path) -> (i32, Value) {
    let mut args = vec!["preview"];
    args.extend(files);
    args.push("--change");
    args.push(change.to_str().unwrap());
    args.push("--format");
    args.push("json");
    invoke(dir, &args)
}

fn apply(dir: &Path, fix: &Path, files: &[&str], out: &Path) -> (i32, Value) {
    let mut args = vec!["apply", fix.to_str().unwrap()];
    args.extend(files);
    args.push("--out");
    args.push(out.to_str().unwrap());
    args.push("--format");
    args.push("json");
    invoke(dir, &args)
}

fn check(dir: &Path, files: &[&str]) -> (i32, Value) {
    let mut args = vec!["check"];
    args.extend(files);
    args.push("--format");
    args.push("json");
    invoke(dir, &args)
}

fn bytes(dir: &Path, names: &[&str]) -> Vec<Vec<u8>> {
    names
        .iter()
        .map(|name| fs::read(dir.join(name)).unwrap())
        .collect()
}

fn assert_same_impact(apply: &Value, check: &Value) {
    let impacts = apply["impacts"].as_array().unwrap();
    assert_eq!(impacts.len(), 1, "{apply}");
    let impact = &impacts[0];
    let error = &check["error"];
    for key in ["code", "message", "line", "column", "span", "related"] {
        assert_eq!(impact[key], error[key], "{key}: {apply} vs {check}");
    }
    assert_eq!(impact["file"], check["file"], "{apply} vs {check}");
}

fn fix(snapshot: &Value, change: &Value) -> Value {
    json!({"snapshot": snapshot, "change": change})
}

#[test]
fn widen_origin_writes_copy_matching_preview() {
    let original = tempfile::tempdir().unwrap();
    write(
        original.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let before = bytes(original.path(), &NAMES);
    let (_, original_check) = check(original.path(), &NAMES);
    let change = json!({
        "kind":"widen_origin",
        "module":"stream",
        "function":"decode",
        "field":"body",
        "sources":"x | y"
    });
    let change_path = write_json(original.path(), "change.json", &change);
    let (preview_code, preview_report) = preview(original.path(), &NAMES, &change_path);
    assert_eq!(preview_code, 1, "{preview_report}");

    let fixes = tempfile::tempdir().unwrap();
    let fix_path = write_json(
        fixes.path(),
        "fix.json",
        &fix(&original_check["snapshot"], &change),
    );
    let out = fixes.path().join("out");
    let (code, report) = apply(original.path(), &fix_path, &NAMES, &out);
    assert_eq!(code, preview_code, "{report}");
    assert_eq!(report["status"], preview_report["status"]);
    assert_eq!(report["snapshot"], preview_report["snapshot"]);
    assert_eq!(report["candidate"], preview_report["candidate"]);
    assert_eq!(report["change"], preview_report["change"]);
    assert_eq!(report["impacts"], preview_report["impacts"]);
    assert_eq!(before, bytes(original.path(), &NAMES));

    let (copy_code, copy_check) = check(&out, &NAMES);
    assert_eq!(copy_code, preview_code);
    assert_eq!(report["candidate"], copy_check["snapshot"]);
    assert_eq!(report["status"], copy_check["status"]);
    assert_same_impact(&report, &copy_check);
}

#[test]
fn stale_snapshot_is_rejected_without_output() {
    let original = tempfile::tempdir().unwrap();
    write(
        original.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let before = bytes(original.path(), &NAMES);
    let (_, original_check) = check(original.path(), &NAMES);
    let snapshot = original_check["snapshot"].as_str().unwrap();
    let mut tampered: Vec<char> = snapshot.chars().collect();
    let last = tampered.len() - 1;
    tampered[last] = if tampered[last] == '0' { '1' } else { '0' };
    let tampered: String = tampered.into_iter().collect();
    assert_ne!(tampered, snapshot);

    let dir = tempfile::tempdir().unwrap();
    let fix_path = write_json(
        dir.path(),
        "fix.json",
        &fix(
            &json!(tampered),
            &json!({
                "kind":"widen_origin",
                "module":"stream",
                "function":"decode",
                "field":"body",
                "sources":"x | y"
            }),
        ),
    );
    let out = dir.path().join("out");
    let (code, report) = apply(original.path(), &fix_path, &NAMES, &out);
    assert_eq!(code, 1, "{report}");
    assert_eq!(report["status"], "stale_snapshot");
    assert_eq!(report["snapshot"], snapshot);
    assert!(!out.exists(), "{report}");
    assert_eq!(before, bytes(original.path(), &NAMES));
}

#[test]
fn variant_and_param_mode_match_preview() {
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
    let (_, original_check) = check(original.path(), &NAMES);
    let change = json!({
        "kind":"add_variant",
        "module":"stream",
        "enum":"Fault",
        "variant":"Timeout"
    });
    let change_path = write_json(original.path(), "change.json", &change);
    let (preview_code, preview_report) = preview(original.path(), &NAMES, &change_path);
    assert_eq!(preview_code, 1, "{preview_report}");
    let fix_path = write_json(
        original.path(),
        "fix.json",
        &fix(&original_check["snapshot"], &change),
    );
    let out = original.path().join("out-variant");
    let (code, report) = apply(original.path(), &fix_path, &NAMES, &out);
    assert_eq!(code, preview_code, "{report}");
    for key in ["status", "snapshot", "candidate", "change", "impacts"] {
        assert_eq!(report[key], preview_report[key], "{key}");
    }
    assert_eq!(before, bytes(original.path(), &NAMES));
    let (copy_code, copy_check) = check(&out, &NAMES);
    assert_eq!(copy_code, preview_code);
    assert_same_impact(&report, &copy_check);

    let lib = "module lib\npub fn consume(data: read Bytes) -> U64 { return byte(data, 0) }\n";
    let app = "module app\nimport lib\npub fn start() -> U64 {\n  val data = \"frame\"\n  val n = lib.consume(data)\n  val m = byte(data, 1)\n  return n + m\n}\n";
    let small = tempfile::tempdir().unwrap();
    write(small.path(), &[("lib.ten", lib), ("app.ten", app)]);
    let files = ["lib.ten", "app.ten"];
    let before = bytes(small.path(), &files);
    let (_, small_check) = check(small.path(), &files);
    let change = json!({
        "kind":"param_mode",
        "module":"lib",
        "function":"consume",
        "name":"data",
        "from":"read",
        "to":"take"
    });
    let change_path = write_json(small.path(), "change.json", &change);
    let (preview_code, preview_report) = preview(small.path(), &files, &change_path);
    assert_eq!(preview_code, 1, "{preview_report}");
    let fix_path = write_json(
        small.path(),
        "fix.json",
        &fix(&small_check["snapshot"], &change),
    );
    let out = small.path().join("out");
    let (code, report) = apply(small.path(), &fix_path, &files, &out);
    assert_eq!(code, preview_code, "{report}");
    for key in ["status", "snapshot", "candidate", "change", "impacts"] {
        assert_eq!(report[key], preview_report[key], "{key}");
    }
    assert_eq!(before, bytes(small.path(), &files));
    let (copy_code, copy_check) = check(&out, &files);
    assert_eq!(copy_code, preview_code);
    assert_same_impact(&report, &copy_check);
}

#[test]
fn existing_output_directory_is_not_overwritten() {
    let original = tempfile::tempdir().unwrap();
    write(
        original.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let before = bytes(original.path(), &NAMES);
    let (_, original_check) = check(original.path(), &NAMES);
    let dir = tempfile::tempdir().unwrap();
    let out = dir.path().join("out");
    fs::create_dir(&out).unwrap();
    fs::write(out.join("keep.txt"), b"untouched").unwrap();
    let fix_path = write_json(
        dir.path(),
        "fix.json",
        &fix(
            &original_check["snapshot"],
            &json!({
                "kind":"widen_origin",
                "module":"stream",
                "function":"decode",
                "field":"body",
                "sources":"x | y"
            }),
        ),
    );
    let (code, report) = apply(original.path(), &fix_path, &NAMES, &out);
    assert_eq!(code, 3, "{report}");
    assert_eq!(report["status"], "input_error");
    assert_eq!(report["error"]["code"], "usage");
    assert_eq!(fs::read(out.join("keep.txt")).unwrap(), b"untouched");
    assert_eq!(fs::read_dir(&out).unwrap().count(), 1);
    assert_eq!(before, bytes(original.path(), &NAMES));
}

#[test]
fn unsupported_change_leaves_no_output() {
    let original = tempfile::tempdir().unwrap();
    write(
        original.path(),
        &[(NAMES[0], READER), (NAMES[1], STREAM), (NAMES[2], SCALE)],
    );
    let before = bytes(original.path(), &NAMES);
    let (_, original_check) = check(original.path(), &NAMES);
    let dir = tempfile::tempdir().unwrap();
    let change = json!({"kind":"rename"});
    let change_path = write_json(dir.path(), "change.json", &change);
    let (preview_code, preview_report) = preview(original.path(), &NAMES, &change_path);
    assert_eq!(preview_code, 2, "{preview_report}");
    let fix_path = write_json(
        dir.path(),
        "fix.json",
        &fix(&original_check["snapshot"], &change),
    );
    let out = dir.path().join("out");
    let (code, report) = apply(original.path(), &fix_path, &NAMES, &out);
    assert_eq!(code, preview_code, "{report}");
    assert_eq!(report["status"], preview_report["status"]);
    assert_eq!(report["reason"], preview_report["reason"]);
    assert_eq!(report["change"], preview_report["change"]);
    assert!(!out.exists(), "{report}");
    assert_eq!(before, bytes(original.path(), &NAMES));
}
