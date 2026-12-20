fn start() -> u8 {
    let input = b"ABC";
    let header = b"xy";
    let field = &input[1..2];
    let key = input[0];
    if key < 65 {
        return 11;
    }
    if key == 65 {
        let moved = header;
        let _code = moved[0];
    }
    let suffix = b"!";
    let _marker = suffix[0];
    field[0]
}

fn main() {
    std::process::exit(i32::from(start()));
}
