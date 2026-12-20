import Std
def strict (p n : UInt32) := decide (p ≤ n) && decide (32 < n - p)
example : strict 8 40 = true := by decide
