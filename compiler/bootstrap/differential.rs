use super::lex;
use crate::{Snapshot, mir, native};
use std::{fs, path::Path, process::Command};

fn number(input: &mut &[u8]) -> usize {
    let mut n = 0;
    loop {
        let (&byte, tail) = input.split_first().expect("incomplete lexer record");
        *input = tail;
        n += usize::from(byte);
        if byte != 255 {
            return n;
        }
    }
}

fn compare(exe: &Path, path: &Path) -> usize {
    let output = Command::new(exe).env_clear().arg(path).output().unwrap();
    assert!(output.status.success(), "{path:?} {:?}", output.stderr);
    assert!(output.stderr.is_empty());
    let snapshot = Snapshot::new(
        path.display().to_string(),
        fs::read_to_string(path).unwrap(),
    );
    let text = snapshot.text();
    let expected = lex(text);
    check_records(&snapshot, &expected, &output.stdout);
    expected.len() - 1
}

pub(super) fn check_records(snapshot: &Snapshot, expected: &[super::Span], mut input: &[u8]) {
    let text = snapshot.text();
    let path = snapshot.file();
    let (mut end, mut line, mut column) = (0, 1, 1);
    for (index, span) in expected.iter().enumerate() {
        let start = end + number(&mut input);
        let length = number(&mut input);
        end = start + length;
        let lines = number(&mut input);
        line += lines;
        if lines != 0 {
            column = 1;
        }
        column += number(&mut input);
        let position = snapshot.diagnostic(span.clone(), "", "");
        assert_eq!(
            (start..end, line, column),
            (span.clone(), position.line, position.column),
            "{path:?} token {index}"
        );
        let (actual, tail) = input.split_at(length);
        assert_eq!(
            actual,
            &text.as_bytes()[span.clone()],
            "{path:?} token {index}"
        );
        input = tail;
    }
    assert!(input.is_empty(), "extra records in {path:?}");
}

// Only infer canonical and legacy sources during repository walks.
// Shared suffixes such as .t and .te require explicit project membership.
fn is_example(path: &Path) -> bool {
    match path.extension().and_then(|x| x.to_str()) {
        Some("tenon") => true,
        Some("ten") => fs::read_to_string(path).is_ok_and(|text| {
            text.lines()
                .map(str::trim_start)
                .find(|line| !line.is_empty() && !line.starts_with("//"))
                .is_some_and(|line| line.split_whitespace().next() == Some("module"))
        }),
        _ => false,
    }
}

#[test]
fn source_suffixes() {
    let dir = tempfile::tempdir().unwrap();
    for (name, body) in [
        ("main.ten", "// sample\n module app"),
        ("old.tenon", "module old"),
        ("chart.ten", "template"),
        ("test.t", "use strict"),
        ("rule.te", "module rules 1.0;"),
    ] {
        fs::write(dir.path().join(name), body).unwrap();
    }
    let mut files = Vec::new();
    examples(dir.path(), &mut files);
    files.sort();
    assert_eq!(files, ["main.ten", "old.tenon"].map(|f| dir.path().join(f)));
}

pub(super) fn examples(dir: &Path, files: &mut Vec<std::path::PathBuf>) {
    for item in fs::read_dir(dir).unwrap() {
        let item = item.unwrap();
        let path = item.path();
        let kind = item.file_type().unwrap();
        if kind.is_dir()
            && item.file_name() != "target"
            && !item.file_name().to_string_lossy().starts_with('.')
        {
            examples(&path, files);
        } else if kind.is_file() && is_example(&path) {
            files.push(path);
        }
    }
}

#[test]
fn lexer_matches_seed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let source = root.join("bootstrap/lexer.ten");
    let text = fs::read_to_string(&source).unwrap();
    #[cfg(feature = "comparison-hints")]
    let text = text.replace(
        "    if a == 33",
        concat!(include_str!("comparison/pairs.inc"), "    if a == 33"),
    );
    let snapshot = Snapshot::new("lexer.ten".into(), text);
    let report = snapshot.check();
    assert!(report.error.is_none(), "{:?}", report.error);
    let program = mir::lower(report.hir.as_ref().unwrap(), "lexer.start").unwrap();
    let dir = tempfile::tempdir().unwrap();
    let exe = dir.path().join("lexer");
    let case = dir.path().join("input");
    let mut files = vec![];
    examples(root, &mut files);
    files.sort();
    assert!(files.contains(&source));
    let mut cases = vec![
        String::new(),
        "/ //x\r\n//".into(),
        "-> == != => ?. ?: / =?> <> === 0a _X42".into(),
        "a>=b a<=b a > = b a < = b".into(),
        "\"\" \"汉🌲//\" \"open\r\n42 \"".into(),
        "é💡\0x\u{301} / / // no newline".into(),
        "x".repeat(255) + " " + &"y".repeat(510) + &"\n".repeat(255),
        " ".repeat(65536) + "tail",
        "a//".to_string() + &"🌲".repeat(8192),
        (0..=127).map(char::from).collect(),
        (0..=0x10ffff)
            .filter_map(char::from_u32)
            .filter(|c| c.is_whitespace())
            .flat_map(|c| [c, 'x'])
            .collect(),
    ];
    // Deterministic mixed input, with delimiters and near misses around Unicode whitespace.
    let alphabet:Vec<_>="ab_09-=>?!:./\" \r\n榫🚀\u{200b}\u{2060}\u{feff}\u{7ff}\u{800}\u{d7ff}\u{e000}\u{10000}\u{10ffff}".chars().collect();
    let mut state = 17u32;
    cases.push(
        (0..8192)
            .map(|_| {
                state = state.wrapping_mul(1664525).wrapping_add(1013904223);
                alphabet[(state >> 8) as usize % alphabet.len()]
            })
            .collect(),
    );
    for profile in [native::Profile::Debug, native::Profile::Release] {
        native::build_files_with_profile(&program, &[&source], &exe, profile).unwrap();
        let total: usize = files.iter().map(|p| compare(&exe, p)).sum();
        let mut extra = 0;
        for data in &cases {
            fs::write(&case, data).unwrap();
            extra += compare(&exe, &case);
        }
        eprintln!(
            "{profile:?}: {} files, {total} tokens, {} boundary cases, {extra} additional tokens, excluding EOF",
            files.len(),
            cases.len()
        );
        for bad in [
            b"\x80".as_slice(),
            b"//\xc0\x80",
            b"\"\xed\xa0\x80",
            b"a\xe0\x9f\xbf",
            b"\xf0\x8f\xbf\xbf",
            b"//\xf4\x90\x80\x80",
            b"\xf5\x80\x80\x80",
            b"x\xf0\x90",
            b"a\xc2x",
        ] {
            assert!(std::str::from_utf8(bad).is_err());
            fs::write(&case, bad).unwrap();
            let out = Command::new(&exe).env_clear().arg(&case).output().unwrap();
            assert_eq!(out.status.code(), Some(8));
            assert!(out.stdout.is_empty());
        }
    }
}
