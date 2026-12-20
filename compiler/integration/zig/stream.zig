pub const Frame = struct { meta: []const u8, body: []const u8 };
pub fn decode(x: []const u8, y: []const u8, empty: bool, failed: bool) error{Malformed, Offline}!?Frame {
    if (failed) return error.Malformed;
    if (empty) return null;
    return .{ .meta = x[0..2], .body = y[1..4] };
}
