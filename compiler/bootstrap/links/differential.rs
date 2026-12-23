use crate::{Snapshot, hir::Op, mir, native};
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    path::Path,
    process::Command,
};

type Edge = (String, usize, Option<(String, usize)>);
fn expected(units: &[Snapshot], m: &crate::hir::Module) -> BTreeSet<Edge> {
    let mut declarations = HashMap::new();
    let mut files = HashMap::new();
    for s in units {
        let ast = super::parse(s).unwrap();
        let module = &s.text()[ast.name];
        files.insert(module, s.id());
        for f in ast.functions {
            declarations.insert(
                (module, &s.text()[f.name.clone()]),
                (s.id().to_owned(), f.name.start),
            );
        }
    }
    let mut edges = BTreeSet::new();
    for f in &m.functions {
        for value in &f.values {
            let target = match &value.op {
                Op::Call { function, .. } => {
                    let callee = &m.functions[*function];
                    Some(declarations[&(callee.module.as_str(), callee.name.as_str())].clone())
                }
                Op::Stdio { .. }
                | Op::ReadFile { .. }
                | Op::Arg { .. }
                | Op::Zeros { .. }
                | Op::Length { .. } => None,
                _ => continue,
            };
            edges.insert((
                files[f.module.as_str()].to_owned(),
                value.span.start,
                target,
            ));
        }
    }
    edges
}

fn run(exe: &Path, units: &[Snapshot]) -> (u8, Vec<Edge>) {
    let mut pack = vec![];
    let mut frames = HashMap::new();
    for s in units {
        pack.extend((s.text().len() as u32).to_le_bytes());
        frames.insert(pack.len(), s.id().to_owned());
        pack.extend(s.text().as_bytes());
    }
    let path = exe.with_extension("pack");
    fs::write(&path, pack).unwrap();
    let output = Command::new(exe).arg(path).output().unwrap();
    assert!(output.stderr.is_empty(), "{:?}", output.stderr);
    let status = u8::try_from(output.status.code().unwrap()).unwrap();
    let (rows, tail) = output.stdout.as_chunks::<17>();
    assert!(tail.is_empty());
    if status != 0 {
        assert_eq!(rows.last().unwrap()[0], status)
    }
    let mut edges = vec![];
    for (i, row) in rows.iter().enumerate() {
        assert_eq!(row[0], if i + 1 == rows.len() { status } else { 0 });
        let word = |at: usize| u32::from_le_bytes(row[at..at + 4].try_into().unwrap()) as usize;
        let target = (word(9) != 0).then(|| (frames[&word(9)].clone(), word(13)));
        edges.push((frames[&word(1)].clone(), word(5), target));
    }
    (status, edges)
}

fn compare(exe: &Path, units: &[Snapshot], want: &BTreeSet<Edge>) {
    let (status, rows) = run(exe, units);
    assert_eq!(status, 0, "{:?}", rows.last());
    let size = rows.len();
    let got: BTreeSet<_> = rows.into_iter().collect();
    assert_eq!(size, got.len());
    let diff = want.symmetric_difference(&got).take(3).collect::<Vec<_>>();
    assert!(diff.is_empty(), "{} vs {}: {diff:?}", want.len(), got.len())
}

fn snapshots(texts: &[&str]) -> Vec<Snapshot> {
    texts
        .iter()
        .enumerate()
        .map(|(i, text)| Snapshot::new(format!("file{i}"), text.to_string()))
        .collect()
}

#[test]
fn links_match_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let paths = [
        "lexer",
        "header/header",
        "names/names",
        "tree/tree",
        "expr/expr",
        "exports/exports",
        "blocks/blocks",
        "bindings/bindings",
        "links/links",
    ]
    .map(|n| root.join(format!("bootstrap/{n}.ten")));
    let mut units = paths
        .each_ref()
        .map(|p| Snapshot::new(p.display().to_string(), fs::read_to_string(p).unwrap()));
    let r = crate::check_files(&units);
    assert!(r.error.is_none(), "{:?}", r.error);
    let m = r.hir.unwrap();
    let want = expected(&units, &m);
    eprintln!(
        "9 files {} calls {} builtins {} imported",
        want.len(),
        want.iter().filter(|e| e.2.is_none()).count(),
        want.iter()
            .filter(|e| e.2.as_ref().is_some_and(|(s, _)| s != &e.0))
            .count()
    );
    let prog = mir::lower(&m, "links.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("links");
    let a = "module a pub fn f(){} fn hidden(){}";
    let b = "module b import a pub fn f(){a.f()}";
    let app = "module app import a import b fn run(){f() a // 🌲\n . f() b.f() len()} fn f(){} fn len(){}";
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&prog, &paths, &exe, profile).unwrap();
        compare(&exe, &units, &want);
        units.reverse();
        compare(&exe, &units, &want);
        let malformed = dir.path().join("bad.pack");
        for (bytes, status) in [
            (vec![], 3),
            (vec![1, 0, 0], 3),
            (vec![2, 0, 0, 0, 1], 3),
            (vec![1, 0, 0, 0, 255], 8),
            (vec![0; 1_048_577], 3),
        ] {
            fs::write(&malformed, bytes).unwrap();
            let bad = Command::new(&exe).arg(&malformed).output().unwrap();
            assert_eq!(bad.status.code(), Some(status));
            assert!(bad.stdout.is_empty());
        }
        let duplicate = snapshots(&[a, "module a"]);
        assert_eq!(run(&exe, &duplicate).0, 12);
        let mut set = snapshots(&[a, b, app]);
        let base = expected(&set, &crate::check_files(&set).hir.unwrap());
        for _ in 0..3 {
            compare(&exe, &set, &base);
            set.swap(0, 1);
            compare(&exe, &set, &base);
            set.swap(0, 1);
            set.rotate_left(1);
        }
        for changed in [
            "module a pub fn f(){} fn secret(){}",
            "module a // hello\npub fn f(){} fn hidden(){}",
        ] {
            let set = snapshots(&[changed, b, app]);
            let next = expected(&set, &crate::check_files(&set).hir.unwrap());
            assert_ne!(base, next);
            compare(&exe, &set, &next);
        }
        for files in [
            vec![a, b, "module m import b fn g(){a.f()}"],
            vec![a, "module m import a fn g(){a.hidden()}"],
            vec![a, "module m import a fn g(){f()}"],
            vec![a, "module m import a fn g(){a.unknown()}"],
            vec![a, "module m import a fn g(){a.f(1)}"],
            vec![a, "module m import a fn g(a: U64){a.f()}"],
            vec![a, "module m import a fn g(){a.f(missing())}"],
            vec!["module m fn g(){len()}"],
            vec!["module m fn g(){x()} fn x(n: U64){}"],
            vec!["module m import absent"],
            vec![a, "module m import a import a"],
            vec!["module m import m"],
            vec!["module m fn f(){} fn f(){}"],
            vec!["module m fn f(){val x=y}"],
        ] {
            let set = snapshots(&files);
            let report = crate::check_files(&set);
            let diagnostic = report.error.unwrap();
            let status = match diagnostic.code {
                "import" => 6,
                "unknown" if diagnostic.message.contains("local") => 4,
                "unknown" => 7,
                "private" => 9,
                "arity" => 10,
                "ambiguous_receiver" => 11,
                "duplicate" => 5,
                _ => panic!("{files:?} {diagnostic:?}"),
            };
            let file = set
                .iter()
                .find(|s| Some(s.file()) == report.file.as_deref())
                .unwrap();
            let (code, rows) = run(&exe, &set);
            assert_eq!(code, status, "{files:?}");
            let row = rows.last().unwrap();
            assert_eq!(
                (row.0.as_str(), row.1),
                (file.id(), diagnostic.span.start),
                "{files:?}"
            );
        }
    }
}
