class Cell
  var n: U32 = 42

actor Main
  new create(env: Env) =>
    let x: Cell ref = Cell
    let y: Cell ref = x
    x.n = 43
    env.out.print(y.n.string())
