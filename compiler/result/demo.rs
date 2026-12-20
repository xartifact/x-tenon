enum Issue {
    Bad,
}

fn lookup() -> Result<Option<u64>, Issue> {
    let input = b"ABC";
    let key = input[0];
    if key < 65 {
        return Err(Issue::Bad);
    }
    if key == 90 {
        return Ok(None);
    }
    Ok(Some(input[1] as u64))
}

fn start() -> Result<u64, Issue> {
    let _header = b"xy";
    let backup = b"K";
    let item = lookup()?;
    Ok(item.unwrap_or_else(|| backup[0] as u64))
}

fn main() {
    match start() {
        Ok(n) => std::process::exit(n as i32),
        Err(Issue::Bad) => {
            eprintln!("tenon: err packet.Issue.Bad");
            std::process::exit(74)
        }
    }
}
