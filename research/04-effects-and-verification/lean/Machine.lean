import Std
theorem machineWindow (p n : UInt32) :
    (p ≤ n ∧ 32 ≤ n - p) ↔ (p + 32 ≥ p ∧ p + 32 ≤ n) := by
  bv_decide
#print axioms machineWindow
