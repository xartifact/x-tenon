#![cfg(all(target_os = "macos", target_arch = "aarch64"))]
use serde_json::Value;
use std::{fs, os::unix::fs::PermissionsExt, path::Path, process::Command};

fn build(dir: &Path, src: &str, expected: i32, out: &str, path: Option<&str>) -> Value {
    fs::write(dir.join("源码.tenon"), src).unwrap();
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_tenon"));
    cmd.current_dir(dir)
        .args(["build", "源码.tenon", "--entry", "demo.start", "-o", out]);
    if let Some(p) = path {
        cmd.env("PATH", p);
    }
    let r = cmd.output().unwrap();
    assert_eq!(r.status.code(), Some(expected), "{r:?}");
    serde_json::from_slice(&r.stdout).unwrap()
}
fn source(expr: &str) -> String {
    format!("module demo pub fn start()->U64{{return {expr}}}")
}
#[test]
fn isolated_native_results() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    for (expr, exit, error) in [
        ("40+2", 42, ""),
        ("39+2", 41, ""),
        ("70", 70, ""),
        ("71", 71, ""),
        ("255", 255, ""),
        ("256", 71, "tenon: exit out of range: 256"),
        (
            "18446744073709551615",
            71,
            "tenon: exit out of range: 18446744073709551615",
        ),
        ("18446744073709551615+1-1", 70, "tenon: U64 overflow"),
        ("0-1+1", 70, "tenon: U64 underflow"),
        ("18446744073709551615-18446744073709551614", 1, ""),
    ] {
        let r = build(root, &source(expr), 0, "my demo", None);
        assert_eq!(r["status"], "ok");
        let result = Command::new(root.join("my demo"))
            .env_clear()
            .output()
            .unwrap();
        assert_eq!(result.status.code(), Some(exit), "{expr}");
        assert_eq!(String::from_utf8(result.stderr).unwrap().trim(), error);
        assert!(result.stdout.is_empty());
    }
}
#[test]
fn failure_never_publishes_or_replaces_source() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let valid = source("1");
    let fail = |src: &str, code: i32, out: &str, path: Option<&str>| {
        build(root, src, code, out, path)["error"]["code"]
            .as_str()
            .unwrap()
            .to_string()
    };
    assert_eq!(fail(&valid, 4, "源码.tenon", None), "output");
    assert_eq!(fs::read_to_string(root.join("源码.tenon")).unwrap(), valid);
    assert_eq!(fail(&valid, 4, "app", Some("")), "toolchain");
    assert_eq!(fail(&source("unknown"), 1, "app", None), "unknown");
    assert!(!root.join("app").exists());
    build(root, &valid, 0, "app", None);
    let before = fs::read(root.join("app")).unwrap();
    let shim = root.join("clang");
    fs::write(&shim,r#"#!/bin/bash
for arg in "$@"; do
 if [[ "$arg" == *.o && "$3" == "-isysroot" && "$5" == *.o ]]; then echo "forced link failure" >&2; exit 1; fi
done
exec /usr/bin/clang "$@"
"#).unwrap();
    fs::set_permissions(&shim, fs::Permissions::from_mode(0o700)).unwrap();
    let path = format!("{}:/usr/bin:/bin", root.display());
    assert_eq!(fail(&valid, 4, "app", Some(&path)), "link");
    assert_eq!(fs::read(root.join("app")).unwrap(), before);
    assert!(!fs::read_dir(root).unwrap().any(|e| {
        e.unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with(".tenon-")
    }));
}
