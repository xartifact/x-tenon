struct Pair<'a, 'b> {
    head: &'a [u8],
    tail: &'b [u8],
}

fn project<'a, 'b>(p: Option<Pair<'a, 'b>>) -> Option<&'b [u8]> {
    p.map(|p| p.tail)
}

#[cfg(escape)]
fn bad<'a>(x: &'a [u8]) -> Option<Pair<'a, 'a>> {
    let local = vec![42u8; 4];
    Some(Pair {
        head: x,
        tail: &local,
    })
}

fn main() {
    let a = Vec::from(b"abcd");
    let b = Vec::from(b"wxyz");
    let holder = Some(Pair {
        head: &b[..2],
        tail: &a[1..4],
    });
    assert_eq!(holder.as_ref().unwrap().head.as_ptr(), b.as_ptr());
    #[cfg(late)]
    drop(b);
    let child = project(holder).unwrap();
    #[cfg(not(late))]
    drop(b);
    assert_eq!(child.as_ptr(), a[1..].as_ptr());
    assert_eq!(child, b"bcd");
    assert_eq!(project(None), None);
    println!("local Some/None, projected tail preserved");
}
