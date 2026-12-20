class Cell
  var n: U32 = 42

actor Worker
  be take(x: Cell val, env: Env) =>
    env.out.print(x.n.string())

actor Main
  new create(env: Env) =>
    let x: Cell val = recover val Cell end
    Worker.take(x, env)
    env.out.print(x.n.string())
