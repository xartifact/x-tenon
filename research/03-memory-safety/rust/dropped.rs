fn main() {
    let x = String::from("Ada");
    let view = &x;
    drop(x);
    println!("{view}");
}
