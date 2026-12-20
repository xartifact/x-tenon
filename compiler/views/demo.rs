fn main() {
    let data = "榫ABC".as_bytes();
    let tail = &data[3..6];
    let field = &tail[1..3];
    let n = field[0];
    std::process::exit(n as i32);
}
