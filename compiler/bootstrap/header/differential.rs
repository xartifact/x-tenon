use super::{
    Module, RESERVED,
    differential::{check_records, examples},
    lex, parse,
};
use crate::{Snapshot, hir, mir, native};
use std::{fs, path::Path, process::Command};

pub(super) fn compare(
    exe: &Path,
    path: &Path,
    src: &Snapshot,
    available: &str,
    exports: Option<&str>,
    error: Option<crate::Diagnostic>,
) {
    let out = Command::new(exe)
        .env_clear()
        .arg(path)
        .arg(available)
        .args(exports)
        .output()
        .unwrap();
    let context = || {
        format!(
            "{} with {available:?}: {:?}",
            src.file(),
            String::from_utf8_lossy(&out.stderr)
        )
    };
    if let Some(d) = error {
        assert_eq!(out.status.code(), Some(1), "{}", context());
        assert_eq!(
            out.stderr,
            format!("{}: {}", d.code, d.message).as_bytes(),
            "{}",
            context()
        );
        check_records(src, &[d.span], &out.stdout);
    } else {
        assert!(out.status.success(), "{}", context());
        assert!(out.stderr.is_empty());
        let Module {
            name,
            imports,
            extensions,
            ..
        } = parse(src).unwrap();
        let mut spans = vec![name];
        spans.extend(imports);
        let tokens = lex(src.text());
        if exports.is_some() {
            let mut uses = tokens.iter().filter(|s| &src.text()[(*s).clone()] == "use");
            for (owner, member) in extensions {
                spans.extend([uses.next().unwrap().clone(), owner, member]);
            }
        }
        let last = spans.last().unwrap().end;
        let stop = tokens.into_iter().find(|s| s.start >= last).unwrap().start;
        spans.push(stop..stop);
        check_records(src, &spans, &out.stdout);
    }
}

#[test]
fn headers_match_seed() {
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
    let program = mir::lower(report.hir.as_ref().unwrap(), "header.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("header");
    let path = dir.path().join("case");
    let mut files = vec![];
    examples(root, &mut files);
    files.sort();
    let mut cases: Vec<(String, String)> = [
        ("", ""),
        ("// empty\n", ""),
        ("import lib", "lib"),
        ("module", ""),
        ("module Foo", ""),
        ("module 7", ""),
        ("module _tmp", ""),
        ("module 榫", ""),
        ("module a", ""),
        ("module a import", ""),
        ("module a import // 🌲\r\n", ""),
        ("module a import Bad", ""),
        ("module a import _bad", ""),
        ("module a import a", ""),
        ("module a import x", "xx"),
        ("module a import x import x", "x"),
        ("module a import x import x", ""),
        ("module a import x import Bad", ""),
        ("module a import x import y import x", "x y"),
        ("module a import x import y import x", "x"),
        ("module a import ab import aB2_", "aB2_ ab"),
        ("module a import ab import aB2_", "ab aB2_"),
        ("module a import ab import aB2_", "ab ab2_"),
        ("module a import lib import lib2", "lib lib2"),
        ("module a import x.y", "x"),
        ("module a module b", ""),
        ("module a", "a"),
        ("module a import x", "a x"),
        (
            "// comment\nmodule\u{2003}a // import b\r\nimport b // end",
            "b",
        ),
        ("module a import b // 🌲\n\u{3000}import b", "b"),
        ("module a import b // same line 🌲", "b"),
        ("module a import lib fn f() {}", "lib"),
        ("module a struct X{}", ""),
        ("module a trait X{}", ""),
        (
            "module a import lib // trailing\nimport lib2 pub fn start()->U64{return 0}",
            "lib2 lib",
        ),
    ]
    .into_iter()
    .map(|(s, a)| (s.into(), a.into()))
    .collect();
    for word in RESERVED.split_ascii_whitespace() {
        cases.push((format!("module {word}"), String::new()));
        cases.push((format!("module a import {word}"), String::new()));
    }
    let names: Vec<_> = (0..64).map(|i| format!("dep{i}")).collect();
    let long = format!(
        "module {} import {}",
        "a".repeat(510),
        names.join(" import ")
    );
    cases.push((long.clone(), names.join(" ")));
    cases.push((long + " import dep0", names.join(" ")));
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&program, &sources, &exe, profile).unwrap();
        let mut count = 0;
        for file in &files {
            let src = Snapshot::new(
                file.display().to_string(),
                fs::read_to_string(file).unwrap(),
            );
            let m = parse(&src).unwrap();
            count += m.imports.len();
            let inventory = m
                .imports
                .into_iter()
                .rev()
                .map(|s| &src.text()[s])
                .collect::<Vec<_>>()
                .join(" ");
            compare(&exe, file, &src, &inventory, None, None);
        }
        let mut failures = 0;
        for (text, available) in &cases {
            fs::write(&path, text).unwrap();
            let src = Snapshot::new(text.clone(), text.clone());
            // Existing modules precede the incoming file, so a duplicate points at its name.
            let deps: Vec<_> = available
                .split_ascii_whitespace()
                .map(|n| Snapshot::new(n.into(), format!("module {n}")))
                .collect();
            let units = deps.iter().chain([&src]).collect();
            let error = hir::check(units, &mut vec![]).err().map(|(s, d)| {
                assert!(std::ptr::eq(s, &src));
                d
            });
            failures += usize::from(error.is_some());
            compare(&exe, &path, &src, available, None, error);
        }
        fs::write(&path, b"module a //\xff").unwrap();
        let bad = Command::new(&exe).arg(&path).arg("").output().unwrap();
        assert_eq!(bad.status.code(), Some(8));
        assert!(bad.stdout.is_empty());
        eprintln!(
            "{profile:?}: {} files, {count} imports, {} extra cases ({failures} rejected) + invalid UTF-8",
            files.len(),
            cases.len()
        );
    }
}
