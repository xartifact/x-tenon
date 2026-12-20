module alloc
fip fun add-one(xs : list<int>) : list<int>
  Cons(1,xs)
pub fun main()
  println(add-one(Nil).length)
