fn main() {
    let x = String::from("Ada");
    drop(x);
    println!("{x}");
}
