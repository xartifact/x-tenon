const stream = @import("stream.zig");
const scale = @import("scale.zig");

fn inspect(empty: bool, failed: bool) u64 {
    const data = "frame";
    const prefix = "xy";
    const item = stream.decode(prefix, data, empty, failed) catch return 91;
    const frame = item orelse return 37;
    return scale.encode(frame.body[1]);
}

pub fn main() u8 {
    return @intCast(inspect(false, false));
}
