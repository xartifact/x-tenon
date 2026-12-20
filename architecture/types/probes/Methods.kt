class Buffer(var n: Int) { fun size() = n }
fun Buffer.size() = 2
fun Buffer.bump() { n++ }
fun main() {
    val b = Buffer(1)
    check(b.size() == 1)
    b.bump()
    check(b.n == 2)
    println("Kotlin member=1, val after extension=2")
}
