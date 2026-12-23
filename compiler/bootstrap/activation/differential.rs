use super::{RESERVED, headers::compare};
use crate::{Snapshot, hir, mir, native};
use std::{fs, path::Path, process::Command};

#[test]
fn use_declarations_match_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let sources = [
        root.join("bootstrap/lexer.ten"),
        root.join("bootstrap/header/header.ten"),
    ];
    let inputs = sources
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    let report = crate::check_files(&inputs);
    assert!(report.error.is_none(), "{:?}", report.error);
    let program = mir::lower(report.hir.as_ref().unwrap(), "header.activate").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("activate");
    let path = dir.path().join("input");
    let client = include_str!("../../methods/client.ten");
    let model = include_str!("../../methods/model.ten");
    let inc = include_str!("../../methods/inc.ten");
    let peek = include_str!("../../methods/peek.ten");
    let mut cases: Vec<String> = [
        "",
        "use inc.advance",
        "use peek.advance use inc.advance",
        "use inc.advance use peek.advance",
        "use inc.advance use inc.advance",
        "use inc.advance use peek.advance use inc.advance",
        "use inc //🌲\r\n .\u{3000}advance // use inc.advance\nuse peek.advance",
        "use inc.advance // tail\nuse inc //🌲\n. advance",
        "use inc.advanceX",
        "use inc.other",
        "use in.advance",
        "use client.advance",
        "use model.readRank",
        "use missing.no",
        "use",
        "use inc",
        "use inc.",
        "use inc advance",
        "use inc..advance",
        "use Inc.advance",
        "use inc.Advance",
        "use inc.🌲",
        "use inc.advance.extra",
        "use inc.advance import peek",
        "use inc.advance use",
        "use inc.advance fn f(){}",
        "use inc.advance pub fn f()->U64{return 0}",
        "use inc.missing use peek.",
    ]
    .iter()
    .map(|suffix| format!("module client import inc import model import peek {suffix}"))
    .collect();
    for word in RESERVED.split_ascii_whitespace() {
        cases.push(format!("module client import inc use inc.{word}"));
        cases.push(format!("module client import inc use {word}.advance"));
    }
    cases.extend([
        client.to_string(),
        "module client use inc.advance".into(),
        "module client import model use inc.advance".into(),
        "module client import bad use inc.advance".into(),
        "module client import bad use inc.".into(),
        "module client import inc import inc use inc.advance".into(),
        "module client import inc use inc.advance use inc.back".into(),
        "module client import inc import peek use peek.back".into(),
    ]);
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&program, &sources, &exe, profile).unwrap();
        let mut rejected = 0;
        let mut run = |text: &str, lib: &str, exports: &str| {
            fs::write(&path, text).unwrap();
            let src = Snapshot::new(text.into(), text.into());
            let deps = [model, lib, peek].map(|s| Snapshot::new("dep".into(), s.into()));
            let error = hir::check(deps.iter().chain([&src]).collect(), &mut vec![])
                .err()
                .map(|(s, d)| {
                    assert!(std::ptr::eq(s, &src), "{d:?}");
                    d
                });
            rejected += usize::from(error.is_some());
            compare(&exe, &path, &src, "peek inc model", Some(exports), error);
        };
        let extra = format!("{inc}\npub fn back(self:read Score)->U64{{return self.id}}");
        for text in &cases {
            run(
                text,
                &extra,
                "use peek.advance use inc.back use inc.advance",
            );
        }
        for lib in [inc.replace("pub fn", "fn"), inc.replace("self", "other")] {
            run(client, &lib, "use peek.advance");
        }
        // Activation succeeds even though a later dot call will be ambiguous.
        let ambiguous = client.replace("inc.advance(edit s, 5)", "edit s.advance(5)");
        let units = [model, inc, peek, &ambiguous].map(|s| Snapshot::new("unit".into(), s.into()));
        assert_eq!(
            crate::check_files(&units).error.unwrap().code,
            "ambiguous_method"
        );
        let src = Snapshot::new("client".into(), ambiguous);
        fs::write(&path, src.text()).unwrap();
        compare(
            &exe,
            &path,
            &src,
            "model peek inc",
            Some("use inc.advance use peek.advance"),
            None,
        );
        for bad in ["inc.advance", "use inc", "use inc+advance", "use inc.fn"] {
            let out = Command::new(&exe)
                .arg(&path)
                .args(["model inc peek", bad])
                .output()
                .unwrap();
            assert_eq!(out.status.code(), Some(3));
            assert!(out.stdout.is_empty());
        }
        eprintln!(
            "{profile:?}: {} cases ({rejected} rejected), separate ambiguous call and four malformed inventories",
            cases.len() + 2
        );
    }
}
