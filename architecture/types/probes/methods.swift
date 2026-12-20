struct Buffer { var n: Int }
extension Buffer {
    mutating func bump() { n += 1 }
    borrowing func size() -> Int { n }
}
var b = Buffer(n: 1)
b.bump()
precondition(b.size() == 2)
print("Swift mutating extension then borrowing=2")
