module noisy
effect fun size() : int

fun fits(pos: int, len: int) : bool
  pos >= 0 && pos <= len && 32 <= len - pos

fun read-window(pos: int) : size bool
  fits(pos, size())

fun apply(action: () -> e bool) : e bool
  action()

fun fixed(pos: int, len: int) : bool
  with fun size() { println("audit"); len }
  apply(fn() read-window(pos))

pub fun main()
  println(fixed(8,40))
  println(fixed(9,40))
  println(fixed(4294967295,4294967295))
  println(fixed(0,32))
  println(fixed(41,40))
