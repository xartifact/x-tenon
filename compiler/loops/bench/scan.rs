fn main() {
    let data = std::env::args().nth(1).unwrap();
    let mut count = 0u64;
    for _ in 0..512 {
        for i in 0..16384 {
            if data.as_bytes()[i] == b'b' {
                count += 1;
                if count == 251 {
                    count = 0;
                }
            }
        }
    }
    std::process::exit(count as i32);
}
