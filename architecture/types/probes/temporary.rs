struct Ticket(&'static str);
impl Drop for Ticket {
    fn drop(&mut self) { println!("drop {}", self.0); }
}
fn inspect(_: &Ticket, n: u64) -> u64 {
    println!("inspect");
    n + 1
}
fn archive(_: Ticket, n: u64) -> u64 {
    println!("archive");
    n + 3
}
fn dispatch(n: Option<u64>) -> Option<u64> {
    Some(archive(Ticket("paper"), inspect(&Ticket("label"), n?)))
}
fn main() {
    assert_eq!(dispatch(Some(1)), Some(5));
    println!("early return");
    assert_eq!(dispatch(None), None);
}
