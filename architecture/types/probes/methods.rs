struct Buffer(u64);
impl Buffer {
    fn size(&mut self) -> u64 { 2 }
    fn finish(self) -> u64 { self.0 }
}
trait View { fn size(&self) -> u64; }
impl View for Buffer { fn size(&self) -> u64 { 1 } }
fn main() {
    let mut b = Buffer(3);
    assert_eq!(b.size(), 1);
    assert_eq!(Buffer::size(&mut b), 2);
    assert_eq!(b.finish(), 3);
    // AFTER_MOVE
    println!("Rust shared trait=1, explicit mutable method=2, consumed=3");
}
