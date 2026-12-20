newtype U32 = x: int | 0 <= x < 4294967296

function Fits(p: U32, n: U32): bool
  ensures Fits(p,n) <==> (p as int) + 32 <= (n as int)
{
  p <= n && 32 <= n - p
}

class Cursor {
  var pos: U32
  var size: U32

  method Advance() returns (ok: bool)
    modifies this`pos
    ensures ok <==> (old(pos) as int) + 32 <= (size as int)
    ensures ok ==> (pos as int) == (old(pos) as int) + 32
    ensures !ok ==> pos == old(pos)
  {
    ok := Fits(pos, size);
    if ok { pos := pos + 32; } else { pos := 0; }
  }
}

method Caller(c: Cursor)
  modifies c`pos
{
  ghost var before := c.pos;
  var ok := c.Advance();
  assert ok ==> c.pos <= c.size;
  assert !ok ==> c.pos == before;
}
