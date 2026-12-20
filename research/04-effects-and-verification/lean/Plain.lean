import Std
def fits (pos len : UInt32) : Bool :=
  decide (pos ≤ len) && decide (32 ≤ len - pos)

