const Score = struct {
    points: u64,
    fn advance(self: *Score, delta: u64) void {
        self.points += delta;
    }
    fn rank(self: Score) u64 {
        return self.points;
    }
};
fn readRank(item: anytype) u64 {
    return item.rank();
}
pub fn encode(raw: u64) u64 {
    var s = Score{ .points = raw };
    s.advance(5);
    return readRank(s);
}
