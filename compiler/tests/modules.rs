use std::{fs, process::Command};
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
use tenon::native;
use tenon::{Snapshot, check_files, mir};
const FAULTS: &str = include_str!("../modules/faults.ten");
const PACKET: &str = include_str!("../modules/packet.ten");
const READER: &str = include_str!("../modules/reader.ten");
fn check(src: &[&str]) -> tenon::Report {
    let inputs: Vec<_> = src
        .iter()
        .enumerate()
        .map(|(i, s)| Snapshot::new(format!("file{i}"), s.to_string()))
        .collect();
    check_files(&inputs)
}

#[test]
fn order_paths_and_content() {
    let paths = [
        "modules/reader.ten",
        "modules/packet.ten",
        "modules/faults.ten",
    ];
    let invoke = |order: [usize; 3]| {
        let p = Command::new(env!("CARGO_BIN_EXE_tenon"))
            .env_clear()
            .env("PATH", "")
            .arg("check")
            .args(order.map(|i| paths[i]))
            .args(["--format", "json"])
            .output()
            .unwrap();
        assert!(p.status.success(), "{p:?}");
        p.stdout
    };
    let baseline = invoke([0, 1, 2]);
    for order in [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] {
        assert_eq!(invoke(order), baseline);
    }
    let report: serde_json::Value = serde_json::from_slice(&baseline).unwrap();
    let renamed = check(&[FAULTS, READER, PACKET]);
    assert_eq!(
        report["snapshot"],
        renamed.snapshot.as_ref().unwrap().as_str()
    );
    let m = renamed.hir.unwrap();
    assert_eq!(
        report["hir"]["functions"],
        serde_json::to_value(&m.functions).unwrap()
    );
    assert_eq!(m.modules[0].file, "file0");
    assert_ne!(
        renamed.snapshot,
        check(&[&FAULTS.replace("Offline", "Gone"), READER, PACKET]).snapshot
    );
    let p = mir::lower(&m, "reader.start").unwrap();
    assert_eq!(p.errors(), ["faults.Issue.Bad", "faults.Issue.Offline"]);
    assert_eq!(p.helpers().len(), 1);
}

#[test]
fn import_and_visibility() {
    for (src, code) in [
        (vec![READER, PACKET], "import"),
        (vec![FAULTS, FAULTS], "duplicate_module"),
        (
            vec![FAULTS, "module a import faults import faults"],
            "import",
        ),
        (vec!["module a import a"], "import"),
        (
            vec![
                FAULTS,
                PACKET,
                "module r import packet fn f()->Result<U64,Issue>{return ok(0)}",
            ],
            "unknown",
        ),
        (
            vec![
                FAULTS,
                PACKET,
                "module r fn f()->U64{return packet.lookup()}",
            ],
            "import",
        ),
        (
            vec![
                FAULTS,
                PACKET,
                "module r import packet fn f()->U64{return lookup()}",
            ],
            "unknown",
        ),
        (
            vec![
                "module a fn f()->U64{return 1}",
                "module r import a fn g()->U64{return a.f()}",
            ],
            "private",
        ),
        (
            vec![
                FAULTS,
                "module a pub enum Issue{Bad}",
                "module r import faults import a fn f()->Result<U64,Issue>{return ok(1)}",
            ],
            "ambiguous",
        ),
        (
            vec![
                "module a import b pub fn f()->U64{return b.g()}",
                "module b import a pub fn g()->U64{return a.f()}",
            ],
            "profile",
        ),
    ] {
        let r = check(&src);
        assert!(r.hir.is_none());
        assert_eq!(r.error.unwrap().code, code, "{src:?}");
    }
}

#[test]
fn nominal_errors_cannot_cross_a_reexport_by_spelling() {
    let caller = "module reader import packet import other pub fn start()->Result<U64,Issue>{val item=packet.lookup()? return ok(item ?: 0)}";
    let r = check(&[
        FAULTS,
        PACKET,
        "module other pub enum Issue{Bad,Offline}",
        caller,
    ]);
    assert_eq!(r.file.as_deref(), Some("file3"));
    let e = r.error.unwrap();
    assert_eq!(e.code, "propagation");
    assert!(e.message.contains("faults.Issue") && e.message.contains("other.Issue"));
    assert_eq!(&caller[e.span], "?");
}

#[test]
fn unused_files_preserve_their_own_coordinates() {
    for bad in [
        "// 榫\nmodule unused fn f()->U64{return missing}",
        "// 榫\nmodule unused fn f(",
    ] {
        let r = check(&[READER, PACKET, bad, FAULTS]);
        assert_eq!(r.file.as_deref(), Some("file2"));
        let e = r.error.unwrap();
        assert_eq!(e.line, 2);
        assert!(bad.get(e.span).is_some());
    }
}

#[test]
#[cfg(unix)]
fn protects_all_inputs_and_aliases() {
    let dir = tempfile::tempdir().unwrap();
    for (name, src) in [("x", READER), ("y", PACKET), ("z", FAULTS)] {
        fs::write(dir.path().join(name), src).unwrap();
    }
    fs::hard_link(dir.path().join("z"), dir.path().join("alias")).unwrap();
    for out in ["x", "y", "z", "alias"] {
        let p = Command::new(env!("CARGO_BIN_EXE_tenon"))
            .current_dir(dir.path())
            .env_clear()
            .args(["build", "x", "y", "z", "--entry", "reader.start", "-o", out])
            .output()
            .unwrap();
        assert_eq!(p.status.code(), Some(4));
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&p.stdout).unwrap()["error"]["code"],
            "output"
        );
    }
}

#[test]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn same_names_scalar_helpers_and_entry_selection() {
    let src = [
        "module a pub fn f()->U64{return 300} pub fn flag()->Bool{return true}",
        "module b import a pub fn f()->U64{if a.flag(){return a . f()-210}return 0}",
        "module c import b pub fn f()->U64{return b.f()+1}",
    ];
    let m = check(&src).hir.unwrap();
    let dir = tempfile::tempdir().unwrap();
    let out = dir.path().join("run");
    for (entry, code) in [("c.f", 91), ("b.f", 90), ("a.f", 71)] {
        let p = mir::lower(&m, entry).unwrap();
        native::build(&p, "modules/reader.ten".as_ref(), &out).unwrap();
        assert_eq!(
            Command::new(&out).output().unwrap().status.code(),
            Some(code)
        );
    }
}

#[test]
fn recursive_diagnostic_avoids_innocent_callees() {
    let r = check(&[
        "module a pub fn leaf()->U64{return 1}",
        "module b import a fn looped()->U64{return a.leaf()+looped()}",
    ]);
    assert_eq!(r.file.as_deref(), Some("file1"));
    assert_eq!(r.error.unwrap().code, "profile");
}
