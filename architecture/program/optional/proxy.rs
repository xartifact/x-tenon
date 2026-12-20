use std::alloc::{GlobalAlloc, Layout, System};
use std::hint::black_box;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

struct Counter;
static ALLOCS: AtomicUsize = AtomicUsize::new(0);
#[global_allocator]
static HEAP: Counter = Counter;

// All requests pass through unchanged to the system allocator.
unsafe impl GlobalAlloc for Counter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        ALLOCS.fetch_add(1, Relaxed);
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, p: *mut u8, layout: Layout) {
        unsafe { System.dealloc(p, layout) }
    }
}

static DROPS: AtomicUsize = AtomicUsize::new(0);
struct Owner(usize, Vec<u8>);
impl Drop for Owner {
    fn drop(&mut self) {
        DROPS.store(10 * DROPS.load(Relaxed) + self.0, Relaxed)
    }
}
struct Pair<'x, 'y> {
    head: &'x [u8],
    tail: &'y [u8],
}
#[derive(Debug, PartialEq)]
enum Issue {
    Bad,
}
#[inline(never)]
fn lookup<'x, 'y>(
    x: &'x [u8],
    y: &'y [u8],
    missing: bool,
    broken: bool,
) -> Result<Option<Pair<'x, 'y>>, Issue> {
    if broken {
        return Err(Issue::Bad);
    }
    if missing {
        return Ok(None);
    }
    Ok(Some(Pair {
        head: &x[0..2],
        tail: &y[1..4],
    }))
}
#[inline(never)]
fn run(
    inputs: (Owner, Owner, Owner),
    missing: bool,
    broken: bool,
    fallbacks: &mut usize,
) -> Result<u8, Issue> {
    let (a, b, backup) = inputs;
    let p = lookup(&b.1, &a.1, missing, broken)?;
    let tail = p.map(|p| {
        assert_eq!(p.head.as_ptr(), b.1.as_ptr());
        p.tail
    });
    drop(b);
    let chosen = tail.unwrap_or_else(|| {
        *fallbacks += 1;
        &backup.1[1..3]
    });
    assert_eq!(
        chosen.as_ptr(),
        if missing {
            backup.1[1..].as_ptr()
        } else {
            a.1[1..].as_ptr()
        }
    );
    let n = black_box(chosen)[0];
    drop(backup);
    drop(a);
    Ok(n)
}
fn main() {
    for size in [4, 4096, 1048576, 16777216] {
        for missing in [false, true] {
            for broken in [false, true] {
                let inputs = (
                    Owner(1, vec![98; size]),
                    Owner(2, vec![119; size]),
                    Owner(3, vec![76; size]),
                );
                let mut fallbacks = 0;
                DROPS.store(0, Relaxed);
                let start = ALLOCS.load(Relaxed);
                let r = run(
                    black_box(inputs),
                    black_box(missing),
                    black_box(broken),
                    &mut fallbacks,
                );
                let count = ALLOCS.load(Relaxed) - start;
                let drops = DROPS.load(Relaxed);
                assert_eq!(count, 0);
                assert_eq!(drops, if broken { 321 } else { 231 });
                assert_eq!(fallbacks, usize::from(!broken && missing));
                assert_eq!(
                    r,
                    if broken {
                        Err(Issue::Bad)
                    } else if missing {
                        Ok(76)
                    } else {
                        Ok(98)
                    }
                );
                println!(
                    "bytes={size} missing={missing} broken={broken} result={r:?} fallbacks={fallbacks} drops={drops} allocations={count}"
                );
            }
        }
    }
}
