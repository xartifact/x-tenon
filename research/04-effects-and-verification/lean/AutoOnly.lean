import Std
theorem checkedWindow (p n : UInt32) :
    (p ≤ n ∧ 32 ≤ n - p) ↔ (p.toNat + 32 ≤ n.toNat) := by
  omega
