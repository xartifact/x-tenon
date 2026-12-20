import Std
def fits (pos len : UInt32) : Bool :=
  decide (pos ≤ len) && decide (32 ≤ len - pos)

theorem exactWindow (p n : UInt32) :
    fits p n = true ↔ p.toNat + 32 ≤ n.toNat := by
  simp [fits]
  by_cases h : p ≤ n
  · rw [and_iff_right h, UInt32.le_iff_toNat_le, UInt32.toNat_sub_of_le _ _ h]
    have bound := UInt32.le_iff_toNat_le.mp h
    change 32 ≤ n.toNat - p.toNat ↔ _
    omega
  · have bound := mt UInt32.le_iff_toNat_le.mpr h
    simp [h]
    omega
#print axioms exactWindow
#eval fits 8 40
#eval fits 9 40
#eval fits 4294967295 4294967295
#eval fits 0 32
#eval fits 41 40
