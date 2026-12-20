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
#[inline(never)]
fn window(data: &[u8], end: usize) -> Option<&[u8]> {
    data.get(1..end)?.get(1..)
}
fn main() {
    println!("slice_descriptor_bytes={}", std::mem::size_of::<&[u8]>());
    for n in [5, 4096, 1048576, 16777216] {
        let owner = vec![7u8; n];
        let start = ALLOCS.load(Relaxed);
        let v = black_box(window(black_box(&owner), black_box(n)).unwrap());
        let mid = ALLOCS.load(Relaxed);
        let copy = black_box(v.to_vec());
        let end = ALLOCS.load(Relaxed);
        assert_eq!(v.as_ptr(), owner[2..].as_ptr());
        assert_ne!(copy.as_ptr(), v.as_ptr());
        assert_eq!(v, copy);
        assert_eq!(mid - start, 0);
        assert_eq!(end - mid, 1);
        println!("bytes={n} offset=2 length={} view_allocs={} copy_allocs={}",v.len(),mid-start,end-mid);
    }
}
