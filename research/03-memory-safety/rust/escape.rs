fn local<'a>() -> &'a str {
    let x = String::from("Ada");
    &x
}
fn main() {}
