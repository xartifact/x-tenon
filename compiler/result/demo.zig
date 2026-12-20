const std = @import("std");
const Issue = error{Bad};

fn lookup() Issue!?u64 {
    const input = "ABC";
    const key = input[0];
    if (key < 65) return error.Bad;
    if (key == 90) return null;
    return input[1];
}

fn start() Issue!u64 {
    const header = "xy";
    const backup = "K";
    const item = try lookup();
    _ = header;
    return item orelse backup[0];
}

pub fn main() u8 {
    const value = start() catch {
        std.debug.print("tenon: err packet.Issue.Bad\n", .{});
        return 74;
    };
    return @intCast(value);
}
