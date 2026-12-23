use super::{differential::examples, headers::compare, parse};
use crate::{Snapshot, mir, native};
use std::{fs, path::Path, process::Command};

fn inventory(exe: &Path, path: &Path, source: &Snapshot) -> String {
    fs::write(path, source.text()).unwrap();
    let output = Command::new(exe).arg(path).output().unwrap();
    assert!(output.status.success(), "{}: {:?}", source.file(), output);
    assert!(output.stderr.is_empty());
    let actual = String::from_utf8(output.stdout).unwrap();
    let parsed = parse(source).unwrap();
    let text = source.text();
    let mut expected = String::new();
    for f in parsed.functions {
        if f.public
            && f.generic.is_none()
            && f.params
                .first()
                .is_some_and(|p| p.mode.is_some() && &text[p.name.clone()] == "self")
        {
            expected.push_str(&format!(
                "use {}.{} ",
                &text[parsed.name.clone()],
                &text[f.name]
            ));
        }
    }
    assert_eq!(actual, expected, "{}", source.file());
    actual
}

#[test]
fn exports_match_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let sources = ["lexer", "header/header", "exports/exports"]
        .map(|p| root.join(format!("bootstrap/{p}.ten")));
    let inputs = sources
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    let report = crate::check_files(&inputs);
    let module = report.hir.unwrap();
    let extract = mir::lower(&module, "exports.start").unwrap();
    let activate = mir::lower(&module, "header.activate").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("extract");
    let act = dir.path().join("activate");
    let path = dir.path().join("input");
    let mut files = vec![];
    examples(root, &mut files);
    let corpus: Vec<_> = files
        .iter()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()))
        .filter(|s| parse(s).is_ok())
        .collect();
    assert!(corpus.len() > 10);
    let model = include_str!("../../methods/model.ten");
    let inc = include_str!("../../methods/inc.ten");
    let peek = include_str!("../../methods/peek.ten");
    let bad = [
        "pub fn f(self: read Bytes) {",
        "pub fn f(self: read Bytes,) {}",
        "pub fn f(self read Bytes) {}",
        "pub fn f<T Ranked>(self: read T) {}",
        "pub fn f<T: Ranked(self: read T) {}",
        "pub fn f(self: read) {}",
        "pub fn f(self: edit Bytes) -> {}",
        "pub fn f()->Result<U64> {}",
        "pub fn f()->view Bytes from () {}",
        "pub fn f()->Option<U64 {}",
        "pub fn fn() {}",
        "pub fn f() {} fn f() {}",
        "fn okName() {}",
        "pub fn f(self: read Bytes, self: Bool) {}",
        "pub fn f(self: read U64) {}",
        "pub fn f(self: take Bool) {}",
        "pub fn f(self: Bytes) {}",
    ];
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&extract, &sources, &exe, profile).unwrap();
        native::build_files_with_profile(&activate, &sources, &act, profile).unwrap();
        for s in &corpus {
            inventory(&exe, &path, s);
        }
        for suffix in bad {
            let text = format!("module lib pub fn okName(self: read Bytes) {{}} {suffix}");
            assert!(
                Snapshot::new("bad".into(), text.clone())
                    .check()
                    .error
                    .is_some(),
                "{suffix}"
            );
            fs::write(&path, text).unwrap();
            let out = Command::new(&exe).arg(&path).output().unwrap();
            assert_eq!(out.status.code(), Some(1), "{suffix}");
            assert!(out.stdout.is_empty(), "{suffix}");
        }
        let mut count = 0;
        let variants = [
            inc.to_string(),
            inc.replace("pub fn", "fn"),
            inc.replace("self", "other"),
            "module inc pub fn advance(self: U64) {}".into(),
            "module inc pub fn advance(self: Bool) {}".into(),
            "module inc pub fn advance(x: U64, self: read Bytes) {}".into(),
            "module inc import model pub fn advance<T: Ranked>(self: read T) -> U64 { return self.rank() }".into(),
            "module inc pub fn advance(self: take Bytes) { release(take self) }".into(),
            "module inc pub fn advance(self: read Bytes) -> view Bytes from self { return slice(self,0,1) }".into(),
            "module inc // pub fn advance(self: read Bytes) {}\n pub fn other() { if true { stdout(\"} pub fn advance(self: read Bytes) {\") } }".into(),
            "module inc pub fn advanceX(self: read Bytes) {} pub fn advance(self //🌲\n: read Bytes) {}".into(),
        ];
        for source in variants {
            let deps =
                [model, source.as_str(), peek].map(|s| Snapshot::new("dep".into(), s.into()));
            let base = crate::check_files(&deps);
            assert!(base.error.is_none(), "{source} {:?}", base.error);
            let list = deps
                .iter()
                .map(|s| inventory(&exe, &path, s))
                .collect::<String>();
            for text in [
                "module client import inc import peek use inc.advance use peek.advance",
                "module client import inc use inc.advanceX",
                "module client import inc use inc.advance use inc.advance",
            ] {
                let src = Snapshot::new("client".into(), text.into());
                let error = crate::hir::check(deps.iter().chain([&src]).collect(), &mut vec![])
                    .err()
                    .map(|(s, d)| {
                        assert!(std::ptr::eq(s, &src));
                        d
                    });
                fs::write(&path, text).unwrap();
                compare(&act, &path, &src, "inc model peek", Some(&list), error);
                count += 1;
            }
        }
        eprintln!(
            "{} parsed files, {} rejected signatures, {count} activations",
            corpus.len(),
            bad.len()
        );
    }
}
