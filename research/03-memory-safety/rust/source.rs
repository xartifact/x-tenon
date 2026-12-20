fn first<'a>(a: &'a str, _b: &str) -> &'a str { a }
fn choose<'a>(a: &'a i32, b: &'a i32) -> &'a i32 {
    if a > b { a } else { b }
}
fn main() {
    let a = String::from("Ada");
    let b = String::from("Bee");
    let v = first(&a, &b);
    drop(b);
    assert_eq!(v, "Ada");
    let a = 42;
    let mut b = 7;
    let v = choose(&a, &b);
    assert_eq!(*v,42);
    b = 1;
    assert_eq!(b,1);
}
