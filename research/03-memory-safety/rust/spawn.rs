fn main() {
    let x = String::from("Ada");
    std::thread::spawn(|| println!("{x}")).join().unwrap();
}
