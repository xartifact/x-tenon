fits : U32, U32 -> Bool
fits = |pos, len| pos <= len and 32 <= len - pos

query! : U32, ({} => U32) => Bool
query! = |pos, read!| fits(pos, read!({}))

expect echo!("audit") == {}
expect !fits(9, 40)
expect !fits(4294967295, 4294967295)
expect fits(0, 32)
expect !fits(41, 40)
main! = |_args| Ok({})
