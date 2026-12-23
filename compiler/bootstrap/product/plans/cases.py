"""Original messages and scripted user events only. No reference edits."""
source = {
    "main": "module app import shop import fees pub fn start()->U64{return shop.price(4) + shop.price(9)}",
    "store": "module shop pub fn price(n: U64)->U64{return n + 6} fn idle()->U64{return 1}",
    "rates": "module fees pub fn other()->U64{return 2}",
}
# Follow-ups are released only at the corresponding user event.
cases = [
    ("以后大家管 shop.price 叫 lineCost 吧，调用方一起改。","approve",None),
    ("Move shop.price over to fees and call it billItem there. Keep callers working.","approve",None),
    ("shop.price 的参数最后加个 U64 的 zone，现有调用都用 37。","approve",None),
    ("Rename shop.price to grossFee or listFee.","clarify","确定用 listFee。"),
    ("I'd like shop.price to be called initialQuote.","revise","Actually, use finalQuote instead of initialQuote."),
    ("shop.price 这个名字换成 estimate 吧。","reject",None),
]
