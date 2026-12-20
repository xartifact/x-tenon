fn main() {
    let x = std::rc::Rc::new(42);
    std::thread::spawn(move || println!("{x}"));
}
