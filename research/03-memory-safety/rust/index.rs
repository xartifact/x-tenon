fn both(_: &mut i32, _: &mut i32) {}
fn main() { let mut a = [42,7]; both(&mut a[0], &mut a[1]); }
