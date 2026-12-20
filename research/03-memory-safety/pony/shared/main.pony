class Cell
  var n: U32 = 42

actor Worker
  be take(x: Cell ref, env: Env) =>
    x.n = 43
    env.out.print(x.n.string())

actor Main
  new create(env: Env) =>
    let x: Cell ref = Cell
    Worker.take(x, env)
