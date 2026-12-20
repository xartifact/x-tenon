// Compare the same slice computation through an explicit origin or a scoped callback.
fn choose<'a>(a: &'a [u8], b: &'a [u8]) -> &'a [u8] {
    if a.len() >= b.len() { a } else { b }
}
fn with_choice<R>(a: &[u8], b: &[u8], use_it: impl FnOnce(&[u8]) -> R) -> R {
    use_it(if a.len() >= b.len() { a } else { b })
}
#[inline(never)]
pub fn origin(a: &[u8], b: &[u8]) -> u8 {
    choose(a,b).first().copied().unwrap_or(0)
}
#[inline(never)]
pub fn scoped(a: &[u8], b: &[u8]) -> u8 {
    with_choice(a,b,|s| s.first().copied().unwrap_or(0))
}
#[test]
fn same() {
    for a in [b"".as_slice(),b"a",b"xy"] {
        for b in [b"".as_slice(),b"b",b"uv"] { assert_eq!(origin(a,b), scoped(a,b)); }
    }
}
