fn main() {
    let mut data = *"榫ABC".as_bytes().first_chunk::<6>().unwrap();
    let (left, right) = data.split_at_mut(4);
    let field = &right[..1];
    left[3] = field[0];
    let _n = field[0];
    data[4] = 0;
    let next = data;
    std::process::exit(i32::from(next[3]) + i32::from(next[4]));
}
