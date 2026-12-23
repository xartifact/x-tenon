source = {
    "main":"module app import shop import fees pub fn start()->U64{return shop.price(4) + shop.price(9)}",
    "store":"module shop pub fn price(n: U64)->U64{return n + 6} fn idle()->U64{return 1}",
    "rates":"module fees pub fn other()->U64{return 2}",
}
shadow = dict(source)
shadow["rates"] += " pub fn price(n: U64)->U64{return n + 1}"
shadow["main"] = shadow["main"].replace("shop.price(9)","fees.price(9)")
jobs = [
    (source,"Move shop.price over to fees and call it billItem there. Keep callers working."),
    (source,"把 shop.price 移动到 fees，并改名为 settleLine。"),
    (source,"Rename shop.price to taxBasis and move it to fees."),
    (shadow,"将 shop.price 改名为 listedTotal，再移到 fees。"),
    (shadow,"I want shop.price to go by quotedNet now."),
    (source,"Move shop.price to fees and call it wholesale or retail."),
]
