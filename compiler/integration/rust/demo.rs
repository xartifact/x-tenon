mod scale;
mod stream;

fn inspect(empty: bool, failed: bool) -> u64 {
    let data = b"frame";
    let prefix = b"xy";
    match stream::decode(prefix, data, empty, failed) {
        Err(_) => 91,
        Ok(None) => 37,
        Ok(Some(item)) => scale::encode(item.body[1].into()),
    }
}

fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(inspect(false, false) as u8)
}
