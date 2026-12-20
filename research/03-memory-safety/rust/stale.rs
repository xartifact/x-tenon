fn main() {
    let mut x = 42;
    let view = &x;
    let edit = &mut x;
    *edit = 43;
    println!("{view}");
}
