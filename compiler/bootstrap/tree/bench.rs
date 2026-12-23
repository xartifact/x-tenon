// Reuse the archived Rust builder without changing its measured sources.
mod seed {
    #![allow(dead_code)]
    include!("../names/bench.rs");
    pub fn table(s: &str, local: bool) -> Vec<u8> {
        Index::build(s, local).table
    }
    pub fn scan(s: &str, available: &str) -> u64 {
        Index::scan(s).resolve(&Index::scan(available), false)
    }
}
use std::{hint::black_box, time::Instant};

unsafe extern "C" {
    fn bench_build(
        s: *const u8,
        n: usize,
        work: *mut u8,
        w: usize,
        out: *mut u8,
        m: usize,
        local: u64,
    ) -> u64;
    fn bench_verify(
        s: *const u8,
        n: usize,
        a: *const u8,
        m: usize,
        old: *const u8,
        k: usize,
        old_a: *const u8,
        j: usize,
        g: *const u8,
        p: usize,
        l: *const u8,
        q: usize,
    ) -> u64;
}
fn fill(s: &str, local: bool, work: &mut [u8], out: &mut [u8]) -> u64 {
    // SAFETY: both writable slices are exclusive and all buffers live through this call.
    unsafe {
        bench_build(
            s.as_ptr(),
            s.len(),
            work.as_mut_ptr(),
            work.len(),
            out.as_mut_ptr(),
            out.len(),
            u64::from(local),
        )
    }
}
struct Index<'a> {
    text: &'a str,
    table: Vec<u8>,
}
fn build(s: &str, local: bool, n: usize) -> Index<'_> {
    let mut work = vec![0; n * 4];
    let mut table = vec![0; n * 4];
    assert_eq!(fill(s, local, &mut work, &mut table), table.len() as u64);
    Index { text: s, table }
}
fn verify(src: &str, available: &str, local: &Index, global: &Index) -> u64 {
    let (g, l) = (&global.table, &local.table);
    // SAFETY: all six views are immutable and each table belongs to its saved text.
    unsafe {
        bench_verify(
            src.as_ptr(),
            src.len(),
            available.as_ptr(),
            available.len(),
            local.text.as_ptr(),
            local.text.len(),
            global.text.as_ptr(),
            global.text.len(),
            g.as_ptr(),
            g.len(),
            l.as_ptr(),
            l.len(),
        )
    }
}
fn compare(s: &str, local: bool) -> Index<'_> {
    let expected = seed::table(s, local);
    let got = build(s, local, expected.len() / 4);
    assert_eq!(got.table, expected, "{}", s.len());
    got
}
fn test() {
    let mut count = 0;
    let mut state = 37u32;
    for n in (0..=128).chain([255, 256, 257, 511, 512, 513, 1023, 1024, 1025, 10000]) {
        let mut src = String::from("module client // 🌲\n");
        let mut available = String::new();
        for _ in 0..n {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            let k = ["a", "a_", "a1", "aB", "b", "b2", "aa", "a", "z"][(state >> 16) as usize % 9];
            src.push_str(&format!("import {k}\n"));
            available.push_str(&format!("{k} "));
        }
        src.push_str("pub fn f() {}");
        compare(&src, true);
        compare(&available, false);
        count += 2;
    }
    for size in [255, 256, 65535, 65536, 16777216] {
        let s = format!("//{}\na b", "x".repeat(size - 3));
        assert_eq!(compare(&s, false).table[4..8], (size as u32).to_le_bytes());
        count += 1;
    }
    let available = "a b c";
    let g = compare(available, false);
    let src = "module main import a import b";
    let l = compare(src, true);
    let other = "module other import c";
    let unchanged = compare(other, true);
    assert_eq!(verify(other, available, &unchanged, &g), 0);
    for new in [
        "module main import b import a",
        "module main import a import a",
        "module main import z import b",
        "module main //x\nimport a import b",
        "module main",
    ] {
        assert_eq!(verify(new, available, &l, &g), 6);
        let rebuilt = compare(new, true);
        assert_eq!(
            verify(new, available, &rebuilt, &g),
            seed::scan(new, available)
        );
        assert_eq!(verify(other, available, &unchanged, &g), 0);
    }
    for new in ["c a b", "a b", "a b d"] {
        assert_eq!(verify(src, new, &l, &g), 7);
        let changed = compare(new, false);
        for index in [&l, &unchanged] {
            assert_eq!(
                verify(index.text, new, index, &changed),
                seed::scan(index.text, new)
            );
        }
    }
    for (a, b) in [(7, 8), (8, 7), (0, 0)] {
        let mut out = vec![42; b];
        assert_eq!(fill(src, true, &mut vec![0; a], &mut out), u32::MAX as u64);
        assert!(out.iter().all(|&v| v == 42));
    }
    let mut out = [42; 16];
    assert_eq!(fill(src, true, &mut [0; 16], &mut out), 8);
    assert_eq!(&out[8..], &[42; 8]);
    eprintln!("{count} exact tables, 5 local edits, 3 inventory changes, 4 capacity checks");
}

fn time(repeat: u32, mut action: impl FnMut() -> u64) -> u128 {
    let start = Instant::now();
    for _ in 0..repeat {
        assert_eq!(black_box(action()), 0);
    }
    start.elapsed().as_nanos() / u128::from(repeat)
}
fn main() {
    test();
    if std::env::args().any(|a| a == "--test-only") {
        return;
    }
    for n in [4, 8, 16, 32, 64, 128, 256, 512, 1024] {
        let repeat = match n {
            0..=16 => 64,
            17..=64 => 16,
            65..=128 => 4,
            _ => 1,
        };
        let names = (0..n).map(|i| format!("dep{i:04}")).collect::<Vec<_>>();
        let a = names.iter().rev().cloned().collect::<Vec<_>>().join(" ");
        let make = |shift: usize| {
            let mut src = if shift == 0 {
                "module main\n".to_owned()
            } else {
                "module main // edit\n".to_owned()
            };
            for k in 0..n {
                src.push_str(&format!("import {}\n", names[(k + shift) % n]));
            }
            src
        };
        let src = make(0);
        let edit = make(1);
        let shared = compare(&a, false);
        compare(&src, true);
        compare(&edit, true);
        for round in -2i32..15 {
            let mut ns = [0; 5];
            for step in 0..5 {
                let i = (step + (round + 2) as usize) % 5;
                ns[i] = time(repeat, || match i {
                    0 => seed::scan(&src, &a),
                    1 => verify(
                        &src,
                        &a,
                        &Index {
                            text: &src,
                            table: seed::table(&src, true),
                        },
                        &Index {
                            text: &a,
                            table: seed::table(&a, false),
                        },
                    ),
                    2 => verify(&src, &a, &build(&src, true, n), &build(&a, false, n)),
                    3 => seed::scan(&edit, &a),
                    _ => verify(&edit, &a, &build(&edit, true, n), &shared),
                });
            }
            if round >= 0 {
                let [scan, rust, tenon, rescan, rebuild] = ns;
                println!(
                    r#"{{"n":{n},"round":{round},"repeat":{repeat},"scan":{scan},"rust":{rust},"tenon":{tenon},"rescan":{rescan},"rebuild":{rebuild}}}"#
                );
            }
        }
    }
}
