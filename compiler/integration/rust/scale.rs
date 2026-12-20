trait Ranked {
    fn rank(&self) -> u64;
}
struct Score {
    points: u64,
}
impl Ranked for Score {
    fn rank(&self) -> u64 {
        self.points
    }
}
impl Score {
    fn advance(&mut self, delta: u64) {
        self.points += delta;
    }
}
fn read_rank<T: Ranked>(item: &T) -> u64 {
    item.rank()
}
pub fn encode(raw: u64) -> u64 {
    let mut s = Score { points: raw };
    s.advance(5);
    read_rank(&s)
}
