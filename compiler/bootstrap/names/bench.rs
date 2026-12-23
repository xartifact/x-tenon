// Linked only against the measurement wrappers in examples/name_ir.rs.
use std::{hint::black_box, time::Instant};
use tenon::{Snapshot, check_files};

unsafe extern "C" {
    fn bench_skip(s: *const u8, n: usize, i: usize) -> usize;
    fn bench_tokenEnd(s: *const u8, n: usize, i: usize) -> usize;
    fn bench_find(s: *const u8, n: usize, t: *const u8, m: usize, k: *const u8, l: usize) -> u64;
    fn bench_resolve(
        s: *const u8,
        n: usize,
        a: *const u8,
        m: usize,
        g: *const u8,
        p: usize,
        l: *const u8,
        q: usize,
        indexed: u64,
    ) -> u64;
}

fn token(s: &str, i: usize) -> Option<(usize, usize)> {
    assert!(i <= s.len());
    // SAFETY: the wrappers read only the borrowed UTF-8 range, and never keep pointers.
    unsafe {
        let at = bench_skip(s.as_ptr(), s.len(), i);
        if at == s.len() {
            return None;
        }
        assert!(at < s.len());
        let end = bench_tokenEnd(s.as_ptr(), s.len(), at);
        assert!(end > at && end <= s.len());
        Some((at, end))
    }
}

// Index lifetime is tied to the exact immutable source, including trivia.
struct Index<'a> {
    text: &'a str,
    table: Vec<u8>,
    scratch: usize,
}
impl<'a> Index<'a> {
    fn scan(text: &'a str) -> Self {
        Self {
            text,
            table: vec![],
            scratch: 0,
        }
    }
    fn build(text: &'a str, local: bool) -> Self {
        assert!(u32::try_from(text.len()).is_ok());
        let mut cursor = 0;
        if local {
            let (s, e) = token(text, 0).unwrap();
            assert_eq!(&text[s..e], "module");
            cursor = token(text, e).unwrap().1;
        }
        let mut spans = Vec::new();
        while let Some((mut at, mut end)) = token(text, cursor) {
            if local {
                if &text[at..end] != "import" {
                    break;
                }
                (at, end) = token(text, end).unwrap();
            }
            spans.push((at as u32, end as u32));
            cursor = end;
        }
        spans.sort_unstable_by_key(|&(a, b)| (&text[a as usize..b as usize], a));
        let mut table = vec![0; spans.len() * 4];
        fn fill(sorted: &[(u32, u32)], dst: &mut [u8], i: usize, k: &mut usize) {
            if i >= sorted.len() {
                return;
            }
            fill(sorted, dst, 2 * i + 1, k);
            dst[4 * i..4 * i + 4].copy_from_slice(&sorted[*k].0.to_le_bytes());
            *k += 1;
            fill(sorted, dst, 2 * i + 2, k);
        }
        fill(&spans, &mut table, 0, &mut 0);
        Self {
            text,
            table,
            scratch: spans.capacity() * size_of::<(u32, u32)>(),
        }
    }
    fn resolve(&self, global: &Self, indexed: bool) -> u64 {
        let (s, a, g, l) = (self.text, global.text, &global.table, &self.table);
        // SAFETY: each view has its exact length, is read-only, and outlives the call.
        unsafe {
            bench_resolve(
                s.as_ptr(),
                s.len(),
                a.as_ptr(),
                a.len(),
                g.as_ptr(),
                g.len(),
                l.as_ptr(),
                l.len(),
                u64::from(indexed),
            )
        }
    }
}

fn differential() {
    let mut probes = 0;
    for count in 0..=65 {
        let words = ["a", "b", "ab", "a1", "a_", "abcd", "aB", "a", "z"];
        let mut text = String::new();
        let mut first = std::collections::HashMap::new();
        for i in 0..count {
            let word = words[(i * 7 + count) % words.len()];
            first.entry(word).or_insert(text.len() as u64 + 1);
            text.push_str(word);
            text.push_str(" // 🌲\n");
        }
        let idx = Index::build(&text, false);
        for key in [
            "a", "b", "ab", "a1", "a_", "abcd", "aB", "abc", "A", "z", "zz",
        ] {
            // SAFETY: each pointer refers to the indicated live byte slice.
            let found = unsafe {
                bench_find(
                    text.as_ptr(),
                    text.len(),
                    idx.table.as_ptr(),
                    idx.table.len(),
                    key.as_ptr(),
                    key.len(),
                )
            };
            assert_eq!(
                found,
                first.get(key).copied().unwrap_or(0),
                "key={key} count={count}"
            );
            probes += 1;
        }
    }
    let mut cases = 0;
    let mut check = |src: &str, available: &str| {
        let mut files = vec![Snapshot::new("main".into(), src.into())];
        files.extend(
            available
                .split_whitespace()
                .map(|name| Snapshot::new(name.into(), format!("module {name}"))),
        );
        let result = check_files(&files);
        let expected = if let Some(error) = result.error {
            // check_files sorts snapshots by digest. The experiment admits the
            // inventory first, so duplicate-module location is tested separately.
            assert_eq!(result.file.as_deref(), Some("main"));
            let code = match error.message.as_str() {
                "self import" => 2,
                "missing module" => 3,
                "duplicate import" => 4,
                _ => panic!("{error:?}"),
            };
            let (lo, hi) = token(src, error.span.start).unwrap();
            assert_eq!(lo..hi, error.span);
            (lo * 8 + code) as u64
        } else {
            0
        };
        for indexed in [false, true] {
            let make = |s, local| {
                if indexed {
                    Index::build(s, local)
                } else {
                    Index::scan(s)
                }
            };
            assert_eq!(
                make(src, true).resolve(&make(available, false), indexed),
                expected,
                "{src} {available} {indexed}"
            );
        }
        cases += 1;
    };
    for available in [
        "a ab abc b aB a_ a1",
        "a1 a_ aB b abc ab a",
        "aB b a_ a1 ab a abc",
    ] {
        for a in ["a", "ab", "abc", "aB", "a_", "a1", "missing", "client"] {
            for b in ["a", "ab", "aB", "a_", "a1", "missing", "client"] {
                check(
                    &format!(
                        "// 🌲\r\nmodule client import {a} // {b}\nimport\u{3000}{b} import {a} import unknown"
                    ),
                    available,
                );
            }
        }
    }
    for src in [
        "module client",
        "module client import a import ab import a_ import aB",
        "module client import a // import b\nimport b fn f(){}",
        "module client import a import b import b import a",
        "module client import aa",
    ] {
        check(src, "b a aB a_ ab");
    }
    check("module client import gone", "");
    check(
        &format!("module client //{}\nimport ab import ab", "x".repeat(66000)),
        "a ab",
    );
    let inventory = (0..10000)
        .map(|i| format!("name{i}"))
        .collect::<Vec<_>>()
        .join(" ");
    check("module client import name9999 import name0", &inventory);
    let source = " // 🌲\nmodule client import bad";
    for indexed in [false, true] {
        let make = |s, local| {
            if indexed {
                Index::build(s, local)
            } else {
                Index::scan(s)
            }
        };
        assert_eq!(
            make(source, true).resolve(&make("a client", false), indexed),
            8 * source.find("client").unwrap() as u64 + 1
        );
    }
    eprintln!(
        "{probes} first-position probes, {cases} seed comparisons plus duplicate module (inventory first)"
    );
}

fn timed<T>(repeat: u32, mut f: impl FnMut() -> T) -> (T, u128) {
    let t = Instant::now();
    for _ in 1..repeat {
        drop(black_box(f()));
    }
    let v = black_box(f());
    (v, t.elapsed().as_nanos() / u128::from(repeat))
}
fn main() {
    differential();
    if std::env::args().any(|a| a == "--test-only") {
        return;
    }
    for n in [0, 1, 2, 4, 8, 12, 16, 24, 32, 128, 512, 1024] {
        let repeat = match n {
            0..=8 => 256,
            9..=32 => 32,
            128 => 4,
            _ => 1,
        };
        let names: Vec<_> = (0..n).map(|i| format!("dep{i:04}")).collect();
        let inventory = names.iter().rev().cloned().collect::<Vec<_>>().join(" ");
        let make = |i: usize| {
            let mut s = if i == 0 {
                "module example\n".to_string()
            } else {
                format!("module client{i}\n")
            };
            for k in 0..n {
                s.push_str("import ");
                s.push_str(&names[(k + i) % n]);
                s.push('\n');
            }
            s
        };
        let files: Vec<_> = (0..8).map(make).collect();
        let changed = make(1).replacen("module client1\n", "module example // edit\n", 1);
        for round in -2i32..15 {
            for count in if round % 2 == 0 { [1, 8] } else { [8, 1] } {
                let batch = &files[..count];
                let scan = || {
                    let g = Index::scan(&inventory);
                    let mut result = 0;
                    for file in batch {
                        result |= Index::scan(file).resolve(&g, false);
                    }
                    result
                };
                let mut scan_ns = 0;
                if round % 2 == 0 {
                    let (v, t) = timed(repeat, scan);
                    assert_eq!(v, 0);
                    scan_ns = t;
                }
                let (g, global_ns) = timed(repeat, || Index::build(&inventory, false));
                let (local, build_ns) = timed(repeat, || {
                    batch
                        .iter()
                        .map(|s| Index::build(s, true))
                        .collect::<Vec<_>>()
                });
                let (v, query_ns) = timed(repeat, || {
                    local.iter().fold(0, |v, f| v | f.resolve(&g, true))
                });
                assert_eq!(v, 0);
                if round % 2 != 0 {
                    let (v, t) = timed(repeat, scan);
                    assert_eq!(v, 0);
                    scan_ns = t;
                }
                let rescan = || Index::scan(&changed).resolve(&Index::scan(&inventory), false);
                let mut rescan_ns = 0;
                if round % 2 == 0 {
                    let (v, t) = timed(repeat, rescan);
                    assert_eq!(v, 0);
                    rescan_ns = t;
                }
                let (updated, rebuild_ns) = timed(repeat, || Index::build(&changed, true));
                let (v, requery_ns) = timed(repeat, || updated.resolve(&g, true));
                assert_eq!(v, 0);
                if round % 2 != 0 {
                    let (v, t) = timed(repeat, rescan);
                    assert_eq!(v, 0);
                    rescan_ns = t;
                }
                let bytes =
                    g.table.capacity() + local.iter().map(|f| f.table.capacity()).sum::<usize>();
                let scratch = g
                    .scratch
                    .max(local.iter().map(|f| f.scratch).max().unwrap());
                if round >= 0 {
                    println!(
                        r#"{{"n":{n},"files":{count},"repeat":{repeat},"round":{round},"scan":{scan_ns},"global":{global_ns},"build":{build_ns},"query":{query_ns},"rescan":{rescan_ns},"rebuild":{rebuild_ns},"requery":{requery_ns},"offsetBytes":{bytes},"scratchBytes":{scratch}}}"#
                    );
                }
            }
        }
    }
}
