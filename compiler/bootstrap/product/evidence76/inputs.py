source = {
    "main": "module app import shop import fees pub fn start()->U64{return shop.price(4) + shop.price(9)}",
    "store": "module shop pub fn price(n: U64)->U64{return n + 6} fn idle()->U64{return 1}",
    "rates": "module fees pub fn other()->U64{return 2}",
}
requests = [
    "Please change the name of shop.price to netCost.",
    "Relocate shop.price to fees under the new name chargeNet with all callers migrated.",
    "在 shop.price 末尾增加参数 district，给所有调用点传 28。",
    "Pull the body of shop.price into a helper called addSix",
    "咱们以后把 shop.price 叫作 ticketCost 吧，调用处也记得一起换。",
    "Could shop.price live in fees instead, keeping its current name?",
    "Rename shop.price to gross or subtotal.",
    "Don't rename shop.price to newPrice. Leave everything as-is.",
]
