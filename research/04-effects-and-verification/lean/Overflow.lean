import Std
def wrapped (p n : UInt32) := decide (p + 32 ≤ n)
example : wrapped 4294967295 4294967295 = true := by decide
example : (4294967295 : Nat) + 32 > 4294967295 := by decide
#eval wrapped 4294967295 4294967295
