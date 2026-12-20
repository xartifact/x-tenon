const std = @import("std");
fn tag() u8 { return 10; }
pub fn main() void {
    var data: [65536]u8 = undefined;
    @memset(&data, tag());
    var digest: [32]u8 = undefined;
    std.crypto.hash.sha2.Sha256.hash(&data, &digest, .{});
    std.debug.print("{s}\n", .{std.fmt.bytesToHex(digest, .lower)});
}
