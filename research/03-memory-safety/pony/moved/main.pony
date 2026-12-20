class Cell
  var n: U32 = 42

actor Worker
  be take(x: Cell iso, env: Env) =>
    x.n = 43
    env.out.print(x.n.string())

actor Main
  new create(env: Env) =>
    let x: Cell iso = recover iso Cell end
    Worker.take(consume x, env)
    env.out.print(x.n.string())
