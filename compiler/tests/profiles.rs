use serde_json::Value;
use std::{fs, path::Path, process::Command};

fn cli(dir: &Path, args: &str, code: i32) -> Value {
    let r = Command::new(env!("CARGO_BIN_EXE_tenon"))
        .current_dir(dir)
        .args(args.split_whitespace())
        .output()
        .unwrap();
    assert_eq!(r.status.code(), Some(code), "{args} {r:?}");
    serde_json::from_slice(&r.stdout).unwrap()
}
#[test]
fn profile_is_explicit_and_checked() {
    let dir = tempfile::tempdir().unwrap();
    let d = dir.path();
    fs::write(
        d.join("m"),
        "module m pub fn start()->U64{val data=arg(0) return byte(data,1)}",
    )
    .unwrap();
    let build = "build m --entry m.start -o x";
    for option in [
        "--profile",
        "--profile fast",
        "--profile debug --profile release",
    ] {
        cli(d, &format!("{build} {option}"), 3);
    }
    cli(d, "check m --profile release", 3);
    for (flags, expected) in [
        ("", "debug"),
        ("--profile debug", "debug"),
        ("--profile release", "release"),
    ] {
        let report = cli(d, &format!("{build} {flags}"), 0);
        assert_eq!(report["profile"], expected);
        let r = Command::new(d.join("x")).arg("x").output().unwrap();
        assert_eq!(r.status.code(), Some(72));
        assert_eq!(r.stderr, b"tenon: byte out of range\n");
    }
}
#[test]
fn store_inherits_profile_and_rejects_mismatch_before_publishing() {
    let dir = tempfile::tempdir().unwrap();
    let d = dir.path();
    let src = d.join("m");
    let lock = d.join("lock");
    fs::write(&src, "module m pub fn start()->U64{return 7}").unwrap();
    let flags = "--store s --lock lock";
    let create = format!("store lock {flags} m --entry m.start --out first --profile release");
    assert_eq!(cli(d, &create, 0)["profile"], "release");
    let old = fs::read(&lock).unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&old).unwrap()["profile"],
        "release"
    );
    for command in ["rebuild", "fanout", "update"] {
        let extra = if command == "fanout" {
            "--out b --out c --out d"
        } else {
            ""
        };
        let r = cli(
            d,
            &format!("store {command} {flags} --out a {extra} --profile debug"),
            3,
        );
        assert_eq!(r["error"]["code"], "profile");
        assert!(!d.join("a").exists());
    }
    fs::write(&src, "module m pub fn start()->U64{return 9}").unwrap();
    cli(
        d,
        &format!("store update {flags} --out a --profile debug"),
        3,
    );
    assert_eq!(fs::read(&lock).unwrap(), old);
    let updated = cli(d, &format!("store update {flags} --out a"), 0);
    assert_eq!(updated["profile"], "release");
    assert_eq!(updated["updated"], true);
    assert_eq!(Command::new(d.join("a")).status().unwrap().code(), Some(9));
    assert_eq!(
        cli(d, &format!("store rebuild {flags} --out b"), 0)["profile"],
        "release"
    );
    cli(
        d,
        "store lock --store s --lock legacy m --entry m.start --out default",
        0,
    );
    let path = d.join("legacy");
    let mut json: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    json["profile"] = "invalid".into();
    fs::write(&path, json.to_string()).unwrap();
    cli(d, "store rebuild --store s --lock legacy --out c", 3);
    json.as_object_mut().unwrap().remove("profile");
    fs::write(&path, json.to_string()).unwrap();
    assert_eq!(
        cli(d, "store rebuild --store s --lock legacy --out c", 0)["profile"],
        "debug"
    );
}
