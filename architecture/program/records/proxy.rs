struct Pair<'h, 't> {
    head: &'h [u8],
    tail: &'t [u8],
}
fn separate<'h, 't>(x: &'h [u8], y: &'t [u8]) -> Pair<'h, 't> {
    Pair {
        head: &x[0..2],
        tail: &y[1..4],
    }
}
#[cfg(shared)]
fn tied<'a>(x: &'a [u8], y: &'a [u8]) -> Pair<'a, 'a> {
    separate(x, y)
}
fn main() {
    let a = Vec::from(b"abcd");
    let b = Vec::from(b"wxyz");
    #[cfg(shared)]
    let p = tied(&b, &a);
    #[cfg(not(shared))]
    let p = separate(&b, &a);
    assert_eq!(p.head.as_ptr(), b.as_ptr());
    #[cfg(project)]
    let tail = p.tail;
    drop(b);
    #[cfg(project)]
    let child = &tail[1..3];
    #[cfg(not(project))]
    let child = &p.tail[1..3];
    assert_eq!(child.as_ptr(), a[2..].as_ptr());
    assert_eq!(child, b"cd");
    println!("size={} child={:?}", std::mem::size_of::<Pair>(), child);
}
