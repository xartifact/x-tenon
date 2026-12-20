// Standalone proxy for representation choices. No Tenon ABI is assumed.
#[cfg(meter)]
use std::alloc::{GlobalAlloc, Layout, System};
use std::{
    hint::black_box,
    mem::size_of,
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
    time::Instant,
};
#[cfg(meter)]
struct Meter;
static CALLS: AtomicUsize = AtomicUsize::new(0);
static BYTES: AtomicUsize = AtomicUsize::new(0);
#[cfg(meter)]
unsafe impl GlobalAlloc for Meter {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        CALLS.fetch_add(1, Relaxed);
        BYTES.fetch_add(l.size(), Relaxed);
        System.alloc(l)
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        System.dealloc(p, l)
    }
}
#[cfg(meter)]
#[global_allocator]
static ALLOC: Meter = Meter;
const N: usize = 200_000;
const PATH: &str = "configuration/local/settings.txt";
type Small = (u32, u32, u32);
type Large = (Small, [u64; 32]);
type Owned = (Small, String);
type Bounded = (Small, [u32; 4]);
#[inline(never)]
fn leaf<E>(i: usize, fail: bool, make: fn(usize) -> E) -> Result<u64, E> {
    if fail {
        Err(make(i))
    } else {
        Ok(i as u64)
    }
}
#[inline(never)]
fn forward<E>(i: usize, fail: bool, make: fn(usize) -> E) -> Result<u64, E> {
    Ok(leaf(i, fail, make)?.wrapping_add(1))
}
#[inline(never)]
fn outer<E>(i: usize, fail: bool, make: fn(usize) -> E) -> Result<u64, E> {
    Ok(forward(i, fail, make)?.wrapping_add(1))
}
fn bench<E>(name: &str, make: fn(usize) -> E) {
    for pct in [0, 1, 100] {
        let mut times = [0f64; 7];
        let mut calls = 0;
        let mut bytes = 0;
        for pass in 0..8 {
            let start = Instant::now();
            CALLS.store(0, Relaxed);
            BYTES.store(0, Relaxed);
            let mut failures = 0;
            for i in 0..N {
                let result = outer(black_box(i), black_box(i % 100 < pct), black_box(make));
                failures += black_box(&result).is_err() as usize;
            }
            calls = CALLS.load(Relaxed);
            bytes = BYTES.load(Relaxed);
            let elapsed = start.elapsed().as_nanos() as f64 / N as f64;
            assert_eq!(failures, N * pct / 100);
            if pass > 0 {
                times[pass - 1] = elapsed
            }
            if matches!(name, "tag" | "small" | "large" | "frames" | "wide") || pct == 0 {
                assert_eq!(calls, 0)
            }
        }
        times.sort_by(f64::total_cmp);
        println!(
            "{name},{},{},{pct},{calls},{bytes},{:.2},{:.2},{:.2}",
            size_of::<E>(),
            size_of::<Result<u64, E>>(),
            times[0],
            times[3],
            times[6]
        );
    }
}
fn small(i: usize) -> Small {
    (7, i as u32, 3)
}
#[inline(never)]
fn transfer(r: Result<u64, Owned>) -> Result<u64, Owned> {
    Ok(r?.wrapping_add(1))
}
fn main() {
    let mut r: Result<u64, Owned> = Err((small(1), PATH.to_owned()));
    let ptr = r.as_ref().unwrap_err().1.as_ptr();
    CALLS.store(0, Relaxed);
    for _ in 0..N {
        r = black_box(transfer(black_box(r)));
    }
    assert_eq!(CALLS.load(Relaxed), 0);
    assert_eq!(ptr, r.unwrap_err().1.as_ptr());
    #[cfg(meter)]
    eprintln!("prebuilt String: {N} transfers, 0 new allocations, same buffer");
    println!("case,error_bytes,result_bytes,fail_pct,alloc_calls,requested_bytes,min_ns,median_ns,max_ns");
    bench("tag", |i| i as u32);
    bench("small", small);
    bench("wide", |i| (7u32, i as u64, 3u64));
    bench::<Bounded>("frames", |i| (small(i), [1, 2, 3, 4]));
    bench::<Large>("large", |i| (small(i), [i as u64; 32]));
    bench("boxed", |i| Box::new((small(i), [i as u64; 32])));
    bench::<Owned>("new_string", |i| (small(i), PATH.to_owned()));
    bench("owned_wide", |i| (7u32, i as u64, 3u64, PATH.to_owned()));
    bench("format", |i| format!("CFG001: line {i}, column 3"));
}
