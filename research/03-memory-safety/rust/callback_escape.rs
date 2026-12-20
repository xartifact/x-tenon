fn with_view<R>(s: &str, use_it: impl FnOnce(&str) -> R) -> R { use_it(s) }
fn main() {
    let s = String::from("Ada");
    let escaped = with_view(&s, |view| view);
    println!("{escaped}");
}
