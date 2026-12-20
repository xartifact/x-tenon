// Single-threaded allocation probe for the three API shapes.
use std::alloc::{GlobalAlloc, Layout, System};
use std::hint::black_box;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
static CALLS: AtomicUsize = AtomicUsize::new(0);
static BYTES: AtomicUsize = AtomicUsize::new(0);
struct Counting;
// SAFETY: no allocations in the counters. Forward requests unchanged to System.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let p = unsafe { System.alloc(layout) };
        if !p.is_null() {
            CALLS.fetch_add(1, Relaxed);
            BYTES.fetch_add(layout.size(), Relaxed);
        }
        p
    }
    unsafe fn dealloc(&self, p: *mut u8, layout: Layout) {
        unsafe { System.dealloc(p, layout) }
    }
}
#[global_allocator]
static GLOBAL: Counting = Counting;
fn choose<'a>(a: &'a [u8], b: &'a [u8]) -> &'a [u8] {
    if a.len() >= b.len() { a } else { b }
}
fn with_choice<T>(a: &[u8], b: &[u8], f: impl FnOnce(&[u8]) -> T) -> T {
    f(choose(a, b))
}
#[inline(never)]
fn origin(a: &[u8], b: &[u8]) -> Option<u8> {
    choose(a, b).first().copied()
}
#[inline(never)]
fn scoped(a: &[u8], b: &[u8]) -> Option<u8> {
    with_choice(a, b, |x| x.first().copied())
}
#[inline(never)]
fn owned(a: &[u8], b: &[u8]) -> Option<u8> {
    black_box(choose(a, b).to_vec()).first().copied()
}
fn main() {
    let data = [9u8; 4096];
    let one = [7u8; 1];
    let cases: &[(&[u8], &[u8])] = &[(&[], &[]), (&one, &data), (&data, &one), (&one, &data[..1])];
    type Op = fn(&[u8], &[u8]) -> Option<u8>;
    for &(a, b) in cases {
        for (name, f) in [
            ("origin", origin as Op),
            ("scoped", scoped as Op),
            ("owned", owned as Op),
        ] {
            let start = (CALLS.load(Relaxed), BYTES.load(Relaxed));
            let result = black_box(f)(black_box(a), black_box(b));
            let count = CALLS.load(Relaxed) - start.0;
            let bytes = BYTES.load(Relaxed) - start.1;
            let expected = if a.len() >= b.len() {
                a.first()
            } else {
                b.first()
            };
            assert_eq!(result.as_ref(), expected);
            let payload = if name == "owned" {
                a.len().max(b.len())
            } else {
                0
            };
            assert_eq!((count, bytes), (usize::from(payload > 0), payload));
            println!(
                "a={} b={} mode={} result={:?} allocations={} allocated_bytes={} explicit_payload_bytes={}",
                a.len(),
                b.len(),
                name,
                result,
                count,
                bytes,
                payload
            );
        }
    }
}
