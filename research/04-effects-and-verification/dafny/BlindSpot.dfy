newtype U32 = x: int | 0 <= x < 4294967296

// This weaker spec prohibits false positives but allows false negatives.
function Fits(p: U32, n: U32): bool
  ensures Fits(p,n) ==> (p as int) + 32 <= (n as int)
{
  p <= n && 32 < n - p
}

lemma ExactlyFullIsRejected()
  ensures !Fits(8, 40)
{}
