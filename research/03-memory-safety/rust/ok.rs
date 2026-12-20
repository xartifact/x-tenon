use std::sync::Arc;
fn both(x: &mut i32, y: &mut i32) { *x += *y; }
fn first(x: &str) -> &str { &x[..0] } // elided output lifetime
fn choose<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() > b.len() { a } else { b }
}
fn main() {
    let mut x = (42, 7);
    let view = &x.0;
    assert_eq!(*view, 42);
    both(&mut x.0, &mut x.1);
    assert_eq!(x.0, 49);
    let mut data = [42,7];
    let (a,b) = data.split_at_mut(1);
    both(&mut a[0], &mut b[0]);
    let mut text = String::from("Ada");
    assert_eq!(first(&text), "");
    assert_eq!(choose(&text, "A"), "Ada");
    std::thread::scope(|s| { s.spawn(|| text.push('!')); });
    let shared = Arc::new(text);
    let other = Arc::clone(&shared);
    std::thread::spawn(move || assert_eq!(&**other,"Ada!")).join().unwrap();
    assert_eq!(&**shared,"Ada!");
    println!("last_use fields split elision choose scoped transfer share OK");
}
