const std = @import("std");
pub fn main(init: std.process.Init.Minimal) u8 {
    var args = init.args.iterate();
    _ = args.next();
    const data = args.next().?;
    var count: u64 = 0;
    for (0..512) |_| {
        for (0..16384) |i| {
            if (data[i] == 'b') {
                count += 1;
                if (count == 251) count = 0;
            }
        }
    }
    return @intCast(count);
}
