include "Window.dfy"

method CountWindows(n: U32) returns (count: U32)
  ensures (count as int) * 32 <= (n as int) < ((count as int) + 1) * 32
{
  var p: U32 := 0;
  count := 0;
  while Fits(p, n)
    invariant p <= n
    invariant (p as int) == (count as int) * 32
    decreases (n as int) - (p as int)
  {
    p := p + 32;
    count := count + 1;
  }
}
