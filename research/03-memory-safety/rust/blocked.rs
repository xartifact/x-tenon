fn choose<'a>(a: &'a i32, b: &'a i32) -> &'a i32 {
    if a > b { a } else { b }
}
fn main() {
    let a = 42;
    let mut b = 7;
    let v = choose(&a, &b);
    b = 1;
    assert_eq!(*v, 42);
    assert_eq!(b, 1);
}
